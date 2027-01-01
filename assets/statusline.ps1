# PAL Status Line - Windows PowerShell version
# Reads JSON from stdin (Claude Code session data) and prints a formatted status line

$data = $input | Out-String | ConvertFrom-Json

# Extract data with fallbacks (PowerShell 5.1 compatible)
$MODEL = if ($data.model.display_name) { $data.model.display_name } else { "Unknown" }
$USED_RAW = $data.context_window.used_percentage
$USED = if ($USED_RAW -ne $null) { [int]$USED_RAW } else { 0 }
$REM_RAW = $data.context_window.remaining_percentage
$REM = if ($REM_RAW -ne $null) { [int]$REM_RAW } else { 0 }
$TOTAL_INPUT = $data.context_window.total_input_tokens
$WINDOW_SIZE = $data.context_window.context_window_size

function Get-ClaudeSettings($projectDir) {
  $claudeDir = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $env:USERPROFILE ".claude" }
  $paths = @("C:\Program Files\ClaudeCode\managed-settings.json")
  if ($projectDir) {
    $paths += Join-Path $projectDir ".claude\settings.local.json"
    $paths += Join-Path $projectDir ".claude\settings.json"
  }
  $paths += Join-Path $claudeDir "settings.json"
  foreach ($path in $paths) {
    if (Test-Path $path) { try { Get-Content -Raw $path | ConvertFrom-Json } catch {} }
  }
}

function Get-ClaudeAutoCompactWindow($projectDir, $modelId) {
  $settings = @(Get-ClaudeSettings $projectDir)
  $candidates = @()
  if ($modelId) { foreach ($s in $settings) { if ($s.modelSettings) { $candidates += $s.modelSettings.$modelId.autoCompactWindow } } }
  foreach ($s in $settings) { $candidates += $s.autoCompactWindow }
  $candidates += $env:CLAUDE_CODE_AUTO_COMPACT_WINDOW
  foreach ($s in $settings) { if ($s.env) { $candidates += $s.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW } }
  foreach ($c in $candidates) { if (($c -as [double]) -gt 0) { return [int][math]::Floor([double]$c) } }
  return $null
}

# Claude's used_percentage is measured against the full model window, while
# auto-compact triggers at the configured cap. CLAUDECODE is set only by Claude Code.
$PROJECT_DIR = if ($data.workspace.project_dir) { $data.workspace.project_dir } else { $data.workspace.current_dir }
$autoCompact = if ($env:CLAUDECODE) { Get-ClaudeAutoCompactWindow $PROJECT_DIR $data.model.id } else { $null }
if ($autoCompact) {
  $effectiveWindow = $autoCompact
  if (($WINDOW_SIZE -ne $null) -and ($effectiveWindow -gt [int]$WINDOW_SIZE)) { $effectiveWindow = [int]$WINDOW_SIZE }
  $usedTokens = $null
  if ($TOTAL_INPUT -ne $null) { $usedTokens = [int]$TOTAL_INPUT }
  elseif (($WINDOW_SIZE -ne $null) -and ($USED_RAW -ne $null)) { $usedTokens = [int]([int]$USED_RAW * [int]$WINDOW_SIZE / 100) }
  if ($usedTokens -ne $null) {
    $USED = [int]($usedTokens * 100 / $effectiveWindow)
    if ($USED -gt 100) { $USED = 100 }
    $REM = 100 - $USED
  }
}
$COST_RAW = $data.cost.total_cost_usd
$COST = if ($COST_RAW -ne $null) { [double]$COST_RAW } else { 0 }
$CWD = if ($data.workspace.current_dir) { $data.workspace.current_dir } else { "~" }
$REPO = if ($data.workspace.repo.name) { $data.workspace.repo.name } else { "" }

# Extract git branch
$BRANCH = ""
try { $BRANCH = & git -C $CWD rev-parse --abbrev-ref HEAD 2>$null } catch { $BRANCH = "" }

# Format directory
$DIR_DISPLAY = if ($REPO) { $REPO } else { Split-Path -Leaf $CWD }

# Format git branch indicator
$GIT_INDICATOR = if ($BRANCH) { "  (git: $BRANCH)" } else { "" }

# Format cost
$COST_STR = '$' + ([math]::Round($COST, 2)).ToString("0.00")

# PAL: Open ISC count - find project matching current directory
# PAL settings: at the PAL home's root, or in memory\ until the owner moves it
$palSettings = Join-Path $env:USERPROFILE ".pal\settings.json"
if (-not (Test-Path $palSettings)) { $palSettings = Join-Path $env:USERPROFILE ".pal\memory\pal-settings.json" }

$OPEN_ISCS = 0
$projectsDir = Join-Path $env:USERPROFILE ".pal\work\projects"
if (-not (Test-Path $projectsDir)) { $projectsDir = Join-Path $env:USERPROFILE ".pal\memory\projects" }
$bindingsFile = Join-Path $env:USERPROFILE ".pal\bindings.json"
if ((Test-Path $projectsDir) -and (Test-Path $bindingsFile)) {
  try {
    $CWD_NORM = $CWD.Replace('/', '\').TrimEnd('\')
    $bindings = Get-Content $bindingsFile -Raw | ConvertFrom-Json
    $project = $bindings.PSObject.Properties |
      ForEach-Object { [pscustomobject]@{ Slug = $_.Name; Path = ([string]$_.Value).Replace('/', '\').TrimEnd('\') } } |
      Where-Object { $CWD_NORM -eq $_.Path -or $CWD_NORM.StartsWith($_.Path + '\', [StringComparison]::OrdinalIgnoreCase) } |
      Sort-Object { $_.Path.Length } -Descending |
      Select-Object -First 1
    if ($project) {
      # Replays tickets.jsonl as src/progress/tickets.ts does: newest line per ticket by at, then close over open, then line
      $ticketLog = Join-Path $projectsDir "$($project.Slug)\tickets.jsonl"
      if (Test-Path $ticketLog) {
        $rank = @{ idea = -1; open = 0; done = 1; retired = 2 }
        $newest = [System.Collections.Generic.Dictionary[string, object]]::new()
        foreach ($line in Get-Content $ticketLog -ErrorAction SilentlyContinue) {
          try { $t = $line | ConvertFrom-Json } catch { continue }
          if (-not $t -or $t.ticket -isnot [string] -or $t.text -isnot [string] -or -not $rank.ContainsKey([string]$t.status)) { continue }
          # ConvertFrom-Json in PowerShell 7 turns ISO dates into DateTime, so read at from the raw line
          $atMatch = [regex]::Match($line, '"at":"([^"]*)"')
          $entry = [pscustomobject]@{ At = $(if ($atMatch.Success) { $atMatch.Groups[1].Value } else { '' }); Rank = $rank[[string]$t.status]; Line = $line; Status = [string]$t.status }
          $held = $null
          if ($newest.TryGetValue($t.ticket, [ref]$held)) {
            $byAt = [string]::CompareOrdinal($entry.At, $held.At)
            $wins = if ($byAt -ne 0) { $byAt -gt 0 } elseif ($entry.Rank -ne $held.Rank) { $entry.Rank -gt $held.Rank } else { [string]::CompareOrdinal($entry.Line, $held.Line) -gt 0 }
            if (-not $wins) { continue }
          }
          $newest[$t.ticket] = $entry
        }
        $OPEN_ISCS = @($newest.Values | Where-Object { $_.Status -eq 'open' }).Count
      }
    }
  } catch { $OPEN_ISCS = 0 }
}

# Create context progress bar - if both are 0, data not yet available (pre-first API call)
$NO_DATA = ($USED_RAW -eq $null -and $REM_RAW -eq $null)
if ($NO_DATA) { $USED = 0; $REM = 100 }
$FILLED = [int]($USED / 5)
$EMPTY = 20 - $FILLED
$BAR = ("#" * $FILLED) + ("-" * $EMPTY)

# ANSI color codes (PowerShell 5.1 compatible - use concatenation to avoid array-index expansion)
$ESC = [char]27
$CYAN   = $ESC + "[36m"
$GREEN  = $ESC + "[32m"
$YELLOW = $ESC + "[33m"
$RED    = $ESC + "[31m"
$DIM    = $ESC + "[90m"
$ITALIC = $ESC + "[3m"
$RESET  = $ESC + "[0m"

# Choose bar color based on context usage
$BAR_COLOR = if ($USED -gt 80) { $RED } elseif ($USED -gt 60) { $YELLOW } else { $GREEN }

# Rate limits (Pro/Max only - absent for other plans)
$FIVE_H_RAW = $data.rate_limits.five_hour.used_percentage
$SEVEN_D_RAW = $data.rate_limits.seven_day.used_percentage

# Daily soft limit - spending the weekly budget evenly is 100/7 ~ 14% per day.
# Shows what is still sustainable per day for the rest of the window: remaining
# budget divided by days left. Dropping under the even-pace ideal means future
# days have already been eaten into. Both inputs are server-reported for the
# whole account, so every machine on the account computes the same figure.
# resets_at is Unix epoch seconds.
$DAY_STR = ""
$RESETS_AT = $data.rate_limits.seven_day.resets_at
if (($SEVEN_D_RAW -ne $null) -and ($RESETS_AT -ne $null)) {
  $now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
  $daysLeft = ([double]$RESETS_AT - $now) / 86400
  if ($daysLeft -gt 0) {
    $dayIdeal = 100 / 7
    $dayRate = (100 - [double]$SEVEN_D_RAW) / $daysLeft
    if ($dayRate -lt 0) { $dayRate = 0 }
    $DAY_COLOR = if ($dayRate -lt $dayIdeal) { $RED } elseif ($dayRate -lt ($dayIdeal * 1.1)) { $YELLOW } else { $GREEN }
    $DAY_FLAG = if ($dayRate -lt $dayIdeal) { " !" } else { "" }
    $DAY_STR = $DAY_COLOR + "day: $([int][math]::Round($dayRate))/$([int][math]::Round($dayIdeal))%$DAY_FLAG" + $RESET + $DIM
  }
}

$RATE_PARTS = @()
if ($FIVE_H_RAW -ne $null) { $RATE_PARTS += "5h: $([int]$FIVE_H_RAW)%" }
if ($SEVEN_D_RAW -ne $null) { $RATE_PARTS += "7d: $([int]$SEVEN_D_RAW)%" }
if ($DAY_STR) { $RATE_PARTS += $DAY_STR }
$RATE_STR = if ($RATE_PARTS.Count -gt 0) { " - " + ($RATE_PARTS -join " | ") } else { "" }

# PAL: Update available check (reads cached result, no network call)
# Emoji constructed at runtime to avoid PS5.1 UTF-8-without-BOM encoding issues
$UPDATE_LINE = ""
$updateCache = Join-Path $env:USERPROFILE ".pal\cache\update-available.json"
if (Test-Path $updateCache) {
  try {
    $uc = Get-Content $updateCache -Raw -ErrorAction SilentlyContinue | ConvertFrom-Json
    if ($uc.available -eq $true) {
      $versionStr = if ($uc.current -ne $uc.latest) { "$($uc.current) -> $($uc.latest)" } else { $uc.current + " (new commits)" }
      # With daily updates on, PAL applies this when the session closes — so the
      # next step is to restart, not to run the command yourself.
      $autoUpdate = $false
      if (Test-Path $palSettings) {
        try { $autoUpdate = (Get-Content $palSettings -Raw | ConvertFrom-Json).autoUpdate.enabled -eq $true } catch {}
      }
      $UPDATE_LINE = if ($uc.major -eq $true) { "[new major] $versionStr  run: pal cli update --major" } elseif ($autoUpdate) { "[update] $versionStr  restart to apply" } else { "[update] $versionStr  run: pal cli update" }
    }
  } catch {}
}

# PAL: Sync - a run in progress, or a problem that needs the user; silent when healthy.
# A run older than ten minutes died, as the sync lock treats it.
$SYNC_LINE = ""
$syncCache = Join-Path $env:USERPROFILE ".pal\cache\sync.json"
if (Test-Path $syncCache) {
  try {
    $sync = Get-Content $syncCache -Raw -ErrorAction Stop | ConvertFrom-Json
    $nowSec = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    $started = if ($sync.startedAt -is [long] -or $sync.startedAt -is [int] -or $sync.startedAt -is [double]) { [long]$sync.startedAt } else { 0 }
    if ($sync.running -eq $true -and ($nowSec - $started) -lt 600) { $SYNC_LINE = "[sync] syncing" }
    elseif ($sync.notice -is [string] -and $sync.notice) { $SYNC_LINE = "! sync: $($sync.notice)" }
  } catch {}
}

# PAL: Health - what the doctor (health.json) and a rejected Claude call (login-rejected.json) left
$palCache = Join-Path $env:USERPROFILE ".pal\cache"
$healthFailing = 0
$healthWarnings = 0
$healthWorst = ""
$healthNotice = ""
$isCount = { param($v) ($v -is [int] -or $v -is [long] -or $v -is [double] -or $v -is [decimal]) -and $v -gt 0 }
$healthCache = Join-Path $palCache "health.json"
if (Test-Path $healthCache) {
  try {
    $health = Get-Content $healthCache -Raw -ErrorAction Stop | ConvertFrom-Json
    if (& $isCount $health.failing) { $healthFailing = [long][math]::Floor([double]$health.failing) }
    if (& $isCount $health.warnings) { $healthWarnings = [long][math]::Floor([double]$health.warnings) }
    if ($health.worst -is [string]) { $healthWorst = $health.worst }
    if ($health.notice -is [string]) { $healthNotice = $health.notice }
  } catch {}
}

$rejectedLabel = ""
$rejectedCache = Join-Path $palCache "login-rejected.json"
if (Test-Path $rejectedCache) {
  $rejectedLabel = "Claude login rejected"
  try {
    if ((Get-Content $rejectedCache -Raw -ErrorAction Stop | ConvertFrom-Json).auth -eq "token") { $rejectedLabel = "Claude token rejected" }
  } catch {}
}

$HEALTH_LINE = ""
$HEALTH_COLOR = $RED
$healthLabel = ""
$healthMore = 0
if ($rejectedLabel) {
  $healthLabel = $rejectedLabel
  $healthMore = $healthFailing
} elseif ($healthFailing -gt 0) {
  $healthLabel = if ($healthWorst) { $healthWorst } else { "Doctor found a failure" }
  $healthMore = $healthFailing - 1
} elseif ($healthNotice) {
  $healthLabel = $healthNotice
  $HEALTH_COLOR = $YELLOW
} elseif ($healthWarnings -gt 0) {
  $healthLabel = if ($healthWarnings -eq 1) { "1 warning" } else { "$healthWarnings warnings" }
  $HEALTH_COLOR = $YELLOW
}
if ($healthMore -gt 0) { $healthLabel += " (+$healthMore more)" }
if ($healthLabel) { $HEALTH_LINE = "! $healthLabel $([char]0x2014) pal cli doctor" }

# Dark factory: one line per task that is building or waiting on the user.
# Reads the tail of each task's own event log, so it stays fast as logs grow.
$FACTORY_LINES = @()
$factoryHome = if ($env:DARK_FACTORY_HOME) { $env:DARK_FACTORY_HOME } else { Join-Path $env:USERPROFILE ".dark-factory" }
$factoryTasks = Join-Path $factoryHome "tasks"
if (Test-Path $factoryTasks) {
  foreach ($taskJson in Get-ChildItem -Path $factoryTasks -Filter "task.json" -Recurse -Depth 1 -ErrorAction SilentlyContinue) {
    try {
      $t = Get-Content $taskJson.FullName -Raw | ConvertFrom-Json
      if ($t.status -ne "running" -and $t.status -ne "waiting") { continue }
      $name = ($t.id -replace '^\d{4}-\d{2}-\d{2}-', '')
      if ($name.Length -gt 28) { $name = $name.Substring(0, 28) }
      if ($t.status -eq "waiting") { $FACTORY_LINES += "[factory] $name - waiting on you"; continue }
      $eventsPath = Join-Path $taskJson.DirectoryName "events.jsonl"
      $events = @()
      if (Test-Path $eventsPath) {
        $events = @(Get-Content $eventsPath -Tail 300 -ErrorAction SilentlyContinue | ForEach-Object { try { $_ | ConvertFrom-Json } catch {} })
      }
      $now = [DateTimeOffset]::UtcNow
      $minsSince = { param($ts) [math]::Floor(($now - [DateTimeOffset]::Parse($ts)).TotalMinutes) }
      $run = $events | Where-Object { $_.event -eq "role_run" } | Select-Object -Last 1
      $gate = $events | Where-Object { $_.event -eq "gate" } | Select-Object -Last 1
      $latest = $events | Select-Object -Last 1
      $line = "[factory] $name"
      $progress = if ($run -and $null -ne $run.step -and $null -ne $run.planned) { "$($run.step)/$($run.planned) " } else { "" }
      $line += if ($run) { " - $progress$($run.role) $(& $minsSince $run.ts)m" } else { " - starting" }
      if ($gate) { $line += if ($gate.result -eq "pass") { " - gate ok" } else { " - gate FAIL" } }
      if ($t.pr -match '/pull/(\d+)') { $line += " - PR #$($Matches[1])" }
      if ($latest -and (& $minsSince $latest.ts) -ge 35) { $line += " - no activity $(& $minsSince $latest.ts)m" }
      $FACTORY_LINES += $line
    } catch {}
  }
}

# PAL: The timebox, unattended or minimum run of this folder or of the project it is in
$RUN_LINES = @()
$runDir = Join-Path $env:USERPROFILE ".pal\cache\run-mode"
if (Test-Path $runDir) {
  $normPath = { param($p) ([string]$p).Replace('/', '\').TrimEnd('\') }
  $runCwd = & $normPath $CWD
  $bindings = $null
  try { $bindings = Get-Content (Join-Path $env:USERPROFILE ".pal\bindings.json") -Raw -ErrorAction Stop | ConvertFrom-Json } catch {}
  $principalZone = [TimeZoneInfo]::Utc
  try {
    $zoneId = (Get-Content $palSettings -Raw -ErrorAction Stop | ConvertFrom-Json).identity.principal.timezone
    if ($zoneId) {
      $principalZone = [TimeZoneInfo]::Local
      $principalZone = [TimeZoneInfo]::FindSystemTimeZoneById($zoneId)
    }
  } catch {}
  foreach ($runJson in Get-ChildItem -Path $runDir -Filter "*.json" -ErrorAction SilentlyContinue) {
    try {
      $r = Get-Content $runJson.FullName -Raw | ConvertFrom-Json
      $until = [DateTimeOffset]::Parse($r.until)
      $pastFloor = $r.latestEnd -and $until -le [DateTimeOffset]::UtcNow
      if ($pastFloor) { $until = [DateTimeOffset]::Parse($r.latestEnd) }
      $leftMins = [math]::Ceiling(($until - [DateTimeOffset]::UtcNow).TotalMinutes)
      if ($r.done -eq $true -or $leftMins -le 0) { continue }
      $root = ""
      if ($bindings -and $bindings.PSObject.Properties[$r.scope]) { $root = & $normPath $bindings.($r.scope) }
      $inScope = ((& $normPath $r.scope) -eq $runCwd) -or ($root -and ($runCwd -eq $root -or $runCwd.StartsWith("$root\", [StringComparison]::OrdinalIgnoreCase)))
      if (-not $inScope) { continue }
      $left = if ($leftMins -ge 60) { "$([math]::Floor($leftMins / 60))h$($leftMins % 60)m" } else { "${leftMins}m" }
      $at = [TimeZoneInfo]::ConvertTime($until, $principalZone).ToString("HH:mm")
      $RUN_LINES += switch ($r.kind) {
        "minimum" {
          $n = @($r.rounds).Count
          $plural = if ($n -eq 1) { "" } else { "s" }
          $when = if ($pastFloor) { "past its floor, until $at at the latest" }
            elseif ($r.latestEnd) { "floor $at, $([TimeZoneInfo]::ConvertTime([DateTimeOffset]::Parse($r.latestEnd), $principalZone).ToString("HH:mm")) at the latest" }
            else { "floor $at" }
          "[minimum run] $when - $left left - $n round$plural"
        }
        "unattended" { "[unattended] until $at - $left left" }
        default { "[timebox] until $at - $left left" }
      }
    } catch {}
  }
}

# Build PAL indicators
$ISC_STR = if ($OPEN_ISCS -gt 0)   { "  " + $DIM + "$OPEN_ISCS open ISCs" + $RESET }  else { "" }

# Line 1: Model, Directory, Git Branch, Open ISCs
Write-Host ($CYAN + "[$MODEL]" + $RESET + " folder: $DIR_DISPLAY" + $DIM + $GIT_INDICATOR + $RESET + $ISC_STR)

# Line 2: Context bar with usage percentage, cost, and rate limits
$CTX_STR = "$USED% - $COST_STR - ${REM}% free"
Write-Host ($BAR_COLOR + $BAR + $RESET + " " + $CTX_STR + $DIM + $RATE_STR + $RESET)

# Line 3: Update available (only when cache says available AND versions differ)
if ($UPDATE_LINE) { Write-Host ($YELLOW + $UPDATE_LINE + $RESET) }
if ($SYNC_LINE) { Write-Host ($YELLOW + $SYNC_LINE + $RESET) }

# Line 3a: Health - the worst failure or the warning count, pointing to the doctor
if ($HEALTH_LINE) { Write-Host ($HEALTH_COLOR + $HEALTH_LINE + $RESET) }

# Line 3b: Dark-factory tasks that are building or waiting on the user
foreach ($factoryLine in $FACTORY_LINES) { Write-Host ($CYAN + $factoryLine + $RESET) }

# Line 3c: The run this session works under
foreach ($runLine in $RUN_LINES) { Write-Host ($YELLOW + $runLine + $RESET) }

# Line 4: Rotating quote (changes every 30 minutes)
$QUOTES = @(
  "Make it work, make it right, make it fast.|Kent Beck"
  "Simplicity is the soul of efficiency.|Austin Freeman"
  "Talk is cheap. Show me the code.|Linus Torvalds"
  "First, solve the problem. Then, write the code.|John Johnson"
  "Premature optimization is the root of all evil.|Donald Knuth"
  "The art of programming is organizing complexity.|Edsger Dijkstra"
  "The best code is no code at all.|Jeff Atwood"
  "Truth can only be found in one place: the code.|Robert C. Martin"
  "A ship in harbor is safe - but that is not what ships are for.|John A. Shedd"
  "Before software can be reusable, it first has to be usable.|Ralph Johnson"
  "Good software makes the complex appear simple.|Grady Booch"
  "Measure twice, cut once.|traditional"
  "An expert has made all possible mistakes in a narrow field.|Niels Bohr"
  "Give me six hours to chop down a tree and I will spend the first four sharpening the axe.|Abraham Lincoln"
  "Don't believe everything you read on the internet.|Abraham Lincoln"
  "Good judgement is the result of experience and experience the result of bad judgement.|Mark Twain"
  "We are what we repeatedly do. Excellence is not an act, but a habit.|Aristotle"
  "Knowing yourself is the beginning of all wisdom.|Aristotle"
  "Do what you can, with what you have, where you are.|Theodore Roosevelt"
  "The two most powerful warriors are patience and time.|Leo Tolstoy"
  "Comparison is the thief of joy.|Theodore Roosevelt"
  "To improve is to change; to be perfect is to change often.|Winston Churchill"
  "Absorb what is useful, discard what is useless, add what is essentially your own.|Bruce Lee"
  "It is not what happens to you, but how you react that matters.|Epictetus"
  "He who has a why can bear almost any how.|Friedrich Nietzsche"
  "In the middle of difficulty lies opportunity.|Albert Einstein"
  "A person who never made a mistake never tried anything new.|Albert Einstein"
  "The journey of a thousand miles begins with one step.|Lao Tzu"
  "The obstacle is the way.|Marcus Aurelius"
  "Whether you think you can or you think you can't - you are right.|Henry Ford"
  "Everything should be made as simple as possible, but not simpler.|Albert Einstein"
  "You miss 100% of the shots you don't take.|Wayne Gretzky"
)
$EPOCH = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$SLOT = [int]([math]::Floor($EPOCH / 5400))
$SLOT_OFFSET = $EPOCH % 5400
if ($SLOT_OFFSET -lt 1800) {
  $QUOTE_IDX = $SLOT % $QUOTES.Count
  $QUOTE_PARTS = $QUOTES[$QUOTE_IDX] -split '\|'
  Write-Host ($DIM + $ITALIC + '"' + $QUOTE_PARTS[0] + '" - ' + $QUOTE_PARTS[1] + $RESET)
}
