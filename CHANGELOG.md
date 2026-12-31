# [0.122.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.121.0...v0.122.0) (2026-12-31)

### Bug Fixes

* a ticket event belongs to its ticket's project, not the folder it was written in ([54cdda7](https://github.com/kovrichard/portable-agent-layer/commit/54cdda712d6836ab111ceea6500c71edfd8e65aa))
* **advisor:** correct the cost note on the history budget ([f33a184](https://github.com/kovrichard/portable-agent-layer/commit/f33a18496b3231a1106ef1cededd73ed9d484252))
* **advisor:** find earlier advice by its printed header, not the command text ([55a12f8](https://github.com/kovrichard/portable-agent-layer/commit/55a12f8a9f013e3605f82c8440accc492d91bc16))
* **advisor:** quiet the spawn guard, match tiers in any case, test every failure kind ([2e07722](https://github.com/kovrichard/portable-agent-layer/commit/2e077222251d05cd52ceb53f1cb097b963688ae3))
* **bronze:** a subagent's compaction is not logged as the main session's ([d88bdcf](https://github.com/kovrichard/portable-agent-layer/commit/d88bdcfd1cb4c1fd6715a1aa020dc85834d0204f))
* claude inference calls no longer save a session transcript ([65376d2](https://github.com/kovrichard/portable-agent-layer/commit/65376d28008f29233e6538d949905b9e8ab5c986)), closes [#525](https://github.com/kovrichard/portable-agent-layer/issues/525)
* claude inference calls run without auto memory ([debec5e](https://github.com/kovrichard/portable-agent-layer/commit/debec5e4cc0817e02ac290c7241e60c59f221cd7)), closes [#525](https://github.com/kovrichard/portable-agent-layer/issues/525)
* **context:** a compacted subagent or session never gets another's exchange ([714044d](https://github.com/kovrichard/portable-agent-layer/commit/714044dceaf2121323702d9bc7898d0c72ff41c8)), closes [#552](https://github.com/kovrichard/portable-agent-layer/issues/552)
* cursor drops its sessionEnd hook and copies its transcripts to raw after every turn ([7bf28c4](https://github.com/kovrichard/portable-agent-layer/commit/7bf28c4e2f491f63f73c4af5ec918964d30423b5))
* **inference:** every failed call says why, in one debug.log line ([e0d78ed](https://github.com/kovrichard/portable-agent-layer/commit/e0d78ed6d74daa4369f7d5df160a1926003ca1c0))
* **install:** a sandboxed PAL_HOME never writes the real agent configs ([4e449c0](https://github.com/kovrichard/portable-agent-layer/commit/4e449c04bfc28414a6d473434619ddbc6a3640d9))
* **install:** a skill link whose target is gone is repaired ([59451ae](https://github.com/kovrichard/portable-agent-layer/commit/59451aea1faea1365c9bbf1518d49685e858addc))
* **install:** sandbox with bun run sandbox, never with PAL_HOME ([8e8d9be](https://github.com/kovrichard/portable-agent-layer/commit/8e8d9beec2b4572207b003d12978dc7be83afae5))
* neutral identifiers in team ticket tests ([91da1a0](https://github.com/kovrichard/portable-agent-layer/commit/91da1a08880c28f8a91491f2b0cd72978d86fdf7))
* neutral names in ticket sharing comments, docs and tests ([3e97a33](https://github.com/kovrichard/portable-agent-layer/commit/3e97a339893cdd587184393f0e7e1a7f25de6172))
* **opencode:** migrate local lint plugin to opencode v2 ([24c0e20](https://github.com/kovrichard/portable-agent-layer/commit/24c0e207a3a14ddc6a750486106d4624588bedcd))
* privacy check skips vendored code in Windows paths, and its tests read Windows paths ([0aad562](https://github.com/kovrichard/portable-agent-layer/commit/0aad562352db9e0ef662e3f1e35ded0278f7323f))
* readers, whose lines stay on their machine, get no team name ([827e660](https://github.com/kovrichard/portable-agent-layer/commit/827e660f992873582457ac0fba08d02c09a09cf4))
* session-start context tells the time in the user's timezone ([4eb8190](https://github.com/kovrichard/portable-agent-layer/commit/4eb8190da40e1fe97b95111984ecea78bbcd23b7))
* settings and team sharing explain what to set, and store errors print as messages ([7be3b14](https://github.com/kovrichard/portable-agent-layer/commit/7be3b140323668f149fab9a2a8219875a607a3e9))
* share commands in team share help are painted like doctor's ([8269839](https://github.com/kovrichard/portable-agent-layer/commit/82698392c6a23d7b79e4c0a7fcfe43f355faadd1))
* team share backfill is recorded in bronze with the day it starts from ([47961b2](https://github.com/kovrichard/portable-agent-layer/commit/47961b2db2f6fa01acb9fcc5eae538c355815070))
* team share preview lists tickets per project in plain sections, as publishing decides them ([dc6e60c](https://github.com/kovrichard/portable-agent-layer/commit/dc6e60cc324d22c1989e347f73083384e3aaae54))
* team sync names a member only after it pulls, so a second machine keeps the name ([db97330](https://github.com/kovrichard/portable-agent-layer/commit/db97330be832eeacfcbba93dff19e38cbaf7b2ae))

### Features

* a project's tickets merge teammates' states without making them yours ([5edc6d8](https://github.com/kovrichard/portable-agent-layer/commit/5edc6d83d2654288cec1604816a9f93e839f54dc))
* **advisor:** eval harness over native advisor call points ([fe5bd8b](https://github.com/kovrichard/portable-agent-layer/commit/fe5bd8b5567f4819c86b5c2a53f16ca3930f8e7a))
* **advisor:** pal cli advise reviews the running Claude Code session ([08a657a](https://github.com/kovrichard/portable-agent-layer/commit/08a657af0d68c9c4e3745231ce4b67703e398b5e))
* **advisor:** per-agent advisor setting, calling rule and ratings ([8e59dde](https://github.com/kovrichard/portable-agent-layer/commit/8e59ddee0d3de7bf42aede6d18680dc9c542b577))
* **bronze:** record Claude Code's version on every model_call ([9aa3876](https://github.com/kovrichard/portable-agent-layer/commit/9aa3876c1486dd7c3d45e7a296a633f5e60977a5))
* **context:** a compacted subagent gets its own brief back ([d40b595](https://github.com/kovrichard/portable-agent-layer/commit/d40b595871bd86647e0847ca7f9e7c568a727226))
* eight-character ticket ids, shown and taken by their shortest unique start ([4a0186a](https://github.com/kovrichard/portable-agent-layer/commit/4a0186afb19822b22c2c443be2d68c26a9a26129))
* **inference:** use Opus 5.6 for large and Sonnet 5.6 for medium ([a5ddaf5](https://github.com/kovrichard/portable-agent-layer/commit/a5ddaf50f1df9e52fc6b84ab9076220e273d87f8))
* pal cli privacy check finds personal names bound for the repository, in shadow ([9a68837](https://github.com/kovrichard/portable-agent-layer/commit/9a6883756e3f9458bd312538d9f98ad5fa66dec5))
* pal cli privacy check takes files, folders and repositories, and configured names ([84ecce4](https://github.com/kovrichard/portable-agent-layer/commit/84ecce4841b323549ea4f23af9054d8162320dfc))
* **project:** ideas are a ticket state, kept out of open lists and context ([a31a6d4](https://github.com/kovrichard/portable-agent-layer/commit/a31a6d4956db303af888a56cbf6ef00086107a41))
* **project:** rename a project and keep its old name as an alias ([3494bdc](https://github.com/kovrichard/portable-agent-layer/commit/3494bdc04f4d1080286836f9fbb01660cde2329b))
* team members go by a name, asked once at create and sync ([cc44089](https://github.com/kovrichard/portable-agent-layer/commit/cc4408975474749a0164a8cc32b124132e944fd4))
* team share duplicates lists likely duplicate tickets and how to merge them ([a3ad722](https://github.com/kovrichard/portable-agent-layer/commit/a3ad722f2965e273db6c07d9cba3603f8e519307))
* team share turns publishing tickets on and off, and team sync publishes them ([347d852](https://github.com/kovrichard/portable-agent-layer/commit/347d852a80dd5bdb0b46d5352eb555f52e5b8055))
* teammates' tickets show in a project of the same repository, with who wrote them ([7b254eb](https://github.com/kovrichard/portable-agent-layer/commit/7b254eb123028e3c988601817cae3a9992773d42))

# [0.121.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.120.0...v0.121.0) (2026-12-15)

### Bug Fixes

* collect opencode 2.x model calls from session_message ([ad6a063](https://github.com/kovrichard/portable-agent-layer/commit/ad6a063d29942695305fb9b41de56f87ebb4608c))
* sync rotate takes pasted answers, counts uploads right and dates names to the second ([c83fc99](https://github.com/kovrichard/portable-agent-layer/commit/c83fc998aa209328bf93af7a64a056d4e3c64fbb))

### Features

* a retention window per backup kind, exact transcript sizes, terminal-only prune ([93e25bd](https://github.com/kovrichard/portable-agent-layer/commit/93e25bd9fefbc1dbbc8c3ea2f369f261056ea7c7)), closes [#521](https://github.com/kovrichard/portable-agent-layer/issues/521)
* keep a user-set number of backups, with pal cli backups list and prune ([7a12b68](https://github.com/kovrichard/portable-agent-layer/commit/7a12b68adcc37edbccae7a402eda53bd9ee15b16)), closes [#521](https://github.com/kovrichard/portable-agent-layer/issues/521)
* log each advisor consultation as its own model_call on the advisor's model ([de04c87](https://github.com/kovrichard/portable-agent-layer/commit/de04c874badace360f3357a6974feda51bcfbd5d))
* opt-in retention window for raw transcript copies ([55fdbf6](https://github.com/kovrichard/portable-agent-layer/commit/55fdbf624bb30c426c60a0bae08e2b0133ed5b8d)), closes [#521](https://github.com/kovrichard/portable-agent-layer/issues/521)
* pal cli sync rotate moves sync to a new account key in a fresh location ([5c6ec38](https://github.com/kovrichard/portable-agent-layer/commit/5c6ec3844876053f3f54b04f37d59332679fee1b))
* pal cli team iam-policy prints a member policy that refuses delete ([a98610f](https://github.com/kovrichard/portable-agent-layer/commit/a98610f9778e47a85d471815b253bbb3ad1019ff))
* pal cli team retract hides one of your own shared events from the team ([1171e7f](https://github.com/kovrichard/portable-agent-layer/commit/1171e7fe47ad0aaf9619fca35e9ce948ce7b34bb))
* pal cli team status shows the team key, roles and what the last sync refused ([941146b](https://github.com/kovrichard/portable-agent-layer/commit/941146bd8993608a5136ccccd63f05f1168430fd))
* sync rotate defaults to a dated sibling of the current location ([1bd4068](https://github.com/kovrichard/portable-agent-layer/commit/1bd4068f859623cd8d1999d63ae2c5b606cd5790))
* team silver: a silver table over team bronze, shown in team status ([3b9489e](https://github.com/kovrichard/portable-agent-layer/commit/3b9489e8430d36c2344cbafa01c641f53c9dbdfb))

# [0.120.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.119.0...v0.120.0) (2026-12-09)

### Bug Fixes

* a broken Claude login warns in the session and fails the doctor ([8412542](https://github.com/kovrichard/portable-agent-layer/commit/84125425f01c5e9e4c9d8bc8b270bbfa11da439e)), closes [#506](https://github.com/kovrichard/portable-agent-layer/issues/506)
* git status probes in hooks never leave a stale index.lock ([7ebacd7](https://github.com/kovrichard/portable-agent-layer/commit/7ebacd74e6167f16da4da505d9c57a95a847ba10)), closes [#509](https://github.com/kovrichard/portable-agent-layer/issues/509)
* joining a team syncs it right away ([47b44f3](https://github.com/kovrichard/portable-agent-layer/commit/47b44f375c6dd523f181d53b2ea6a059fd45da52))

### Features

* answers in your own words are labelled with what you meant ([6df8627](https://github.com/kovrichard/portable-agent-layer/commit/6df8627981021bb64f93ae00d22073bfb8d22e51))
* each asked question carries its session, project and wait time ([c9446c1](https://github.com/kovrichard/portable-agent-layer/commit/c9446c1f37081afb20ae458df741f0f0579e3f9b))
* each asked question points at the prompt that led to it ([9a19fce](https://github.com/kovrichard/portable-agent-layer/commit/9a19fce9b0138cc1ca490e950bf82a59bc04abaa))
* pal cli wrapped shows how often you take the recommended answer ([77c113a](https://github.com/kovrichard/portable-agent-layer/commit/77c113ac19567dc72bb0eff31dbd6e998110f57b))
* question answers keep every option, its position and the picks ([824f9fd](https://github.com/kovrichard/portable-agent-layer/commit/824f9fd9fb4eb3f596f379499a27a1dc9fa649dd))

# [0.119.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.118.0...v0.119.0) (2026-12-08)

### Bug Fixes

* a demotion snapshots the loser's streams; later publishes are refused ([350d233](https://github.com/kovrichard/portable-agent-layer/commit/350d233b441e3e19a55e6e092f6e9b354963adf8))
* a member without write uploads nothing at team sync and is told why ([057c477](https://github.com/kovrichard/portable-agent-layer/commit/057c477e77c9df401ef0f26f061a96935f7d3107))
* a removed writer's earlier work stays readable for everyone, pinned at the removal ([e84d341](https://github.com/kovrichard/portable-agent-layer/commit/e84d3410e99fc0ce36e78992918df89da3f1838f))
* a team log refuses a key id that is not 32 hex, and checks the genesis owner ([b4cae9a](https://github.com/kovrichard/portable-agent-layer/commit/b4cae9a8fd5d8d06f77879ea9523080d16330a3a))
* a team log refuses an add whose member id or keys do not fit ([f8a7e9c](https://github.com/kovrichard/portable-agent-layer/commit/f8a7e9c9d4eb1d9d9963b99c4e1e30d827f750ce))
* a team skill you keep as your own identical copy is installed, not a clash ([8230b73](https://github.com/kovrichard/portable-agent-layer/commit/8230b7308dc59feadcd653459094f79e430d8dbe))
* **bindings:** record each binding with no event and never offer a rebuild that drops bindings ([b852e77](https://github.com/kovrichard/portable-agent-layer/commit/b852e77477d31fff1e7788c21c09143bd66547bc))
* **bronze:** move the event field registry out of events.ts ([0b5e8f2](https://github.com/kovrichard/portable-agent-layer/commit/0b5e8f256cbdc19c98560831bbba515eb01774f5)), closes [#427](https://github.com/kovrichard/portable-agent-layer/issues/427) [#428](https://github.com/kovrichard/portable-agent-layer/issues/428)
* **cli:** load the screening module lazily so a missing dependency cannot stop the doctor ([9389f99](https://github.com/kovrichard/portable-agent-layer/commit/9389f99017fec718164e5778512acfbf190cf656))
* **cli:** make wrapped and doctor fast again ([e372222](https://github.com/kovrichard/portable-agent-layer/commit/e372222e3af3b5ff73b8c8363ab650d1eb12d1b7))
* **collect:** leave out Antigravity conversations that never ran ([ff78b02](https://github.com/kovrichard/portable-agent-layer/commit/ff78b02eeb8261b241244a44787fd4def31a69b0))
* composite verify is strict and a malformed key answers false ([3c640fa](https://github.com/kovrichard/portable-agent-layer/commit/3c640fa106a9da9c0128eb4443c43d9fac01ab90))
* **dark-factory:** run no role on Fable; the PO takes Opus at xhigh effort ([7218ef6](https://github.com/kovrichard/portable-agent-layer/commit/7218ef60e691f17980da3ecf787117ac74111f02))
* find the folders a decoy needs by walking up, not from mkdir's return ([19a76af](https://github.com/kovrichard/portable-agent-layer/commit/19a76af1c0bdb675ed345c2526b1822dd0ef713c))
* **hooks:** resolve Claude hook scripts from the project root ([3dac216](https://github.com/kovrichard/portable-agent-layer/commit/3dac2161aa2e3e453f1d0f279b32fb1f38014c54))
* load the prompt library only when connect asks ([4336d55](https://github.com/kovrichard/portable-agent-layer/commit/4336d55ace8fab0b7f4739e2c52975fc97ad3bc5))
* **migrate:** print each step of a data move as it starts ([d110bcc](https://github.com/kovrichard/portable-agent-layer/commit/d110bcc10d6ea7e46873704268c335cd2f64bb21))
* **migrate:** say how to get a busy-refused data move through ([38455d4](https://github.com/kovrichard/portable-agent-layer/commit/38455d45b7774c396f3f0af0ae27daa9b576fa42))
* never change or remove a user's own auto mode entries ([456e485](https://github.com/kovrichard/portable-agent-layer/commit/456e48535ba92d713b6d7c47e0f18cfc04ec61cd))
* pal cli update in a clone installs the pulled lockfile ([47c37a4](https://github.com/kovrichard/portable-agent-layer/commit/47c37a43a9872dd3aca8f2d3828f726299de9ab9)), closes [#497](https://github.com/kovrichard/portable-agent-layer/issues/497)
* **progress:** stop at GIT_CEILING_DIRECTORIES when finding a worktree's main checkout ([2560b0c](https://github.com/kovrichard/portable-agent-layer/commit/2560b0c01877eedcf9d091876b31dd443f4a8504))
* refuse a team silver log that does not end at the head verified against the store ([e1fc69e](https://github.com/kovrichard/portable-agent-layer/commit/e1fc69e06d379f85861201f7465cd66e55044b5d))
* refuse manifests signed on a log fork; approve names its version ([556d6a9](https://github.com/kovrichard/portable-agent-layer/commit/556d6a9f2b2936c2b9ba49f25a2b326eda8db3e8))
* refuse team manifests whose names or segment numbers are not ids ([39e8dd6](https://github.com/kovrichard/portable-agent-layer/commit/39e8dd6e9a47cbe9e89aa76f68338a20bf51c8c9))
* replay refuses a team skill whose name is not a skill name ([3fa4f6f](https://github.com/kovrichard/portable-agent-layer/commit/3fa4f6f2030d8654c3ca8572263d0baac15ba2ef))
* **safety:** keep the screened target and failure in the content store, where long text belongs ([67bb365](https://github.com/kovrichard/portable-agent-layer/commit/67bb365b07949084f7e6cac52f36acdbb9028a1c))
* **safety:** skip image and PDF reads in injection screening instead of sending their base64 as text ([97eb0d8](https://github.com/kovrichard/portable-agent-layer/commit/97eb0d8451996dd4ae979cd6821ad3840b496091))
* **shield:** keep the honeytoken command off the ledger's dependencies ([67ef05b](https://github.com/kovrichard/portable-agent-layer/commit/67ef05b4e75254dbc021c25cdf45ccd02830a60d))
* **skills:** count the skills of the plugins PAL ships as PAL's ([306bef0](https://github.com/kovrichard/portable-agent-layer/commit/306bef0aa18edb987467dd539cc8955528daeb99))
* **skills:** read a block-scalar description in full instead of its '>' marker ([55b4af7](https://github.com/kovrichard/portable-agent-layer/commit/55b4af7a09dc4b383ce2f48fe4772d27deeb3a9c))
* **sync:** keep the upload cursor on a line boundary when a local line lands mid-pull ([895b0bc](https://github.com/kovrichard/portable-agent-layer/commit/895b0bc47452aecc7c501d4f95ac5e1b6ed7fbf1))
* team repair replaces altered log entries, segments and wraps ([cfa5619](https://github.com/kovrichard/portable-agent-layer/commit/cfa5619eb3315413fd0bf0eca464bc9b4cc60b96))
* team skill publish help names its folder the same on every OS ([e145a3b](https://github.com/kovrichard/portable-agent-layer/commit/e145a3bec3f7b452559e67f3d6c7d9d70d0d025f))
* team sync keeps an upload across a failed pull and takes each event once ([0e6d14e](https://github.com/kovrichard/portable-agent-layer/commit/0e6d14e71ff1041b37ade4d46fc9d6881dd0f2f8))
* **test:** anchor algorithm-runs timestamps to now, not 2026-11-15 ([00fc3f5](https://github.com/kovrichard/portable-agent-layer/commit/00fc3f5e7358317bb4a7f79378fbc1e8708e3c43))
* the team skill judge asks a model only when settings name its caller ([6195203](https://github.com/kovrichard/portable-agent-layer/commit/6195203822eea5fc240d4ca6d1fdc70e2789c455))
* tighten PAL's auto mode entries after Claude Code's critique ([8639971](https://github.com/kovrichard/portable-agent-layer/commit/8639971e40e0df2e8cef39f353aae17ee42961b6))
* wrap keys before a new reader's entry; team repair restores log and wraps ([41186a1](https://github.com/kovrichard/portable-agent-layer/commit/41186a141001973b6759d4729b534ffaf92fc37c))
* writers hold lines while a removed reader holds the key; a lost manifest goes up later ([f783ff3](https://github.com/kovrichard/portable-agent-layer/commit/f783ff3f9ba0c27b555f3b15f345052b8fe88440))
* your own copy of a team skill is linked into every agent ([95af2e1](https://github.com/kovrichard/portable-agent-layer/commit/95af2e1165d527e7511d9696d0b088456e1a3700))

### Features

* a team identity without a personal sync lives on the machine and moves into the sync later ([5ba869e](https://github.com/kovrichard/portable-agent-layer/commit/5ba869e284712565f272c1fe5b4fffb5ff329dfd))
* backtest set and promptfoo eval for the team skill change judge ([66c62aa](https://github.com/kovrichard/portable-agent-layer/commit/66c62aa9d7fd2427c50e53815831001797826267))
* **bronze:** keep each turn's working narration and thinking next to its reply ([c557459](https://github.com/kovrichard/portable-agent-layer/commit/c557459f2eda2185b6d4c90a5ea978e8fc4cb5a7))
* connect honeytokens to dyepack so stolen decoys call home ([348c276](https://github.com/kovrichard/portable-agent-layer/commit/348c2769340afb83221cda3d014564b1c673ab98))
* **context:** add pal cli context to measure PAL's context footprint ([b1f41e4](https://github.com/kovrichard/portable-agent-layer/commit/b1f41e421a14af5956c5b1f6716920b07ab272c0))
* **context:** after a compaction, re-send only where the work stands and the project here ([220a449](https://github.com/kovrichard/portable-agent-layer/commit/220a449032712efc614dba7700b2afbfc2d0b3f0))
* **context:** list PAL's skills and subagents apart from personal ones ([eb08074](https://github.com/kovrichard/portable-agent-layer/commit/eb08074399646dd236007b1a81101e2062b568ab))
* **context:** split the footprint by machine and filter it to one with --machine ([7863d9a](https://github.com/kovrichard/portable-agent-layer/commit/7863d9a2be536ee4e893c237f03ab7f0c5067033))
* **control-room:** a Skills page with each skill's uses, last use and size ([433516c](https://github.com/kovrichard/portable-agent-layer/commit/433516ce70141997c3d4fa96287a4fb4a99a2e81)), closes [#85a1](https://github.com/kovrichard/portable-agent-layer/issues/85a1)
* **control-room:** name the skills columns plainly and give the toggles Calibrate's rounded look ([52fcc81](https://github.com/kovrichard/portable-agent-layer/commit/52fcc8176aa18ce966ecbe37c593828466b08125))
* **control-room:** show hint precision per trigger on the Skills page ([d179f45](https://github.com/kovrichard/portable-agent-layer/commit/d179f45faa18f42ea8aced7ec019c1b1e27f2248))
* **cost:** read pal cli cost from silver ([520f942](https://github.com/kovrichard/portable-agent-layer/commit/520f94246db55e10be9d252cfd51224e1b4b23d3))
* **cost:** split the cost by machine and filter it to one with --machine ([226f09f](https://github.com/kovrichard/portable-agent-layer/commit/226f09fe5cda7ce271d48fb8d6746442506fba60))
* join a team by invite, approved by a PIN the newcomer reads out ([964d438](https://github.com/kovrichard/portable-agent-layer/commit/964d438f2885fde4b5b058cb3e285cc3a50cd753))
* **ledger:** name each row's machine as it was named then, from silver ([22eca7b](https://github.com/kovrichard/portable-agent-layer/commit/22eca7bbf44c31baf7ce0cf9cc108e4e7aa13f9d))
* name the calls that ran someone else's code while a leaked canary was live ([5861c2b](https://github.com/kovrichard/portable-agent-layer/commit/5861c2b67b2974049003219a1462036521608e77))
* one post-quantum team identity per person, kept in personal sync ([9ed74c1](https://github.com/kovrichard/portable-agent-layer/commit/9ed74c1fba3af0b79d24e7a8741e0e181610b122))
* other machines join your team through the personal sync ([46c7a1a](https://github.com/kovrichard/portable-agent-layer/commit/46c7a1a404fb8a3c195c7b115bd15d864b12646a))
* pal cli team leave forgets the team on this machine, after a y/N that defaults to no ([6827cff](https://github.com/kovrichard/portable-agent-layer/commit/6827cff6567e56b2da5802e2a1f747fd4fbb42de))
* pin, roll back and diff team skill versions ([a2971dc](https://github.com/kovrichard/portable-agent-layer/commit/a2971dc4b8b10e2e30ac939c1e888e9875a56239))
* post-quantum crypto crate for team memory ([92920e6](https://github.com/kovrichard/portable-agent-layer/commit/92920e6297e5082b7e89bd46696af84addfb52ff))
* pull dyepack hits into bronze and plant decoys where folders are missing ([2455829](https://github.com/kovrichard/portable-agent-layer/commit/24558296208cce89a54eb3cbab32ebae6ad93173))
* rotate dyepack canaries at each session start and pull hits hourly ([c823172](https://github.com/kovrichard/portable-agent-layer/commit/c82317263a49dab17aef26baddcd7522662e6aea))
* **runs:** record every step of a time box or unattended run in bronze ([1f9c06c](https://github.com/kovrichard/portable-agent-layer/commit/1f9c06c58924ddbbd043c7c394d750f896cc90d2))
* **safety:** fit images to the sizes TypeSafe takes before screening them ([11e4975](https://github.com/kovrichard/portable-agent-layer/commit/11e497542e855e2fb54e7ac38d0d4b1ca7268d0e))
* **safety:** media flags in the incubated shield, so images can be screened as images ([d1f4cbd](https://github.com/kovrichard/portable-agent-layer/commit/d1f4cbda2659d1e8c204ba5c19287fa8c684e26d))
* **safety:** screen tool results from outside sources for prompt injection, in shadow mode ([80bf300](https://github.com/kovrichard/portable-agent-layer/commit/80bf3008e829da84325b4f8eae1dd23968300a25))
* **screen:** record what a live screen would do with each verdict ([e80e996](https://github.com/kovrichard/portable-agent-layer/commit/e80e996011e1552677b98924602b860cde606f56))
* set up S3 keys from the CLI, typed hidden in a real terminal only ([f21e8c6](https://github.com/kovrichard/portable-agent-layer/commit/f21e8c605206a9c50f1b78095266c1733cb2c210))
* **shield:** a hook-bypass guard that spots skipped git hooks, in shadow ([4baff65](https://github.com/kovrichard/portable-agent-layer/commit/4baff657ccb9e34b15b292802d96a9833e9e684f))
* **shield:** a secret guard that tells using a credential from reading it, in shadow ([bbc745c](https://github.com/kovrichard/portable-agent-layer/commit/bbc745c61b59ccc2481b04941e98da7f268c1702))
* **shield:** honeytokens for gh, npm and kubectl credentials ([780ae50](https://github.com/kovrichard/portable-agent-layer/commit/780ae5050be83415f55ceb0c3705ba4c3c3afcbf))
* **shield:** honeytokens in the session context and the agent's shell ([88fae32](https://github.com/kovrichard/portable-agent-layer/commit/88fae326ac60611eaf82f75595a07500162e2cc1))
* **shield:** honeytokens, decoy credentials whose every touch is logged ([5cbc8c9](https://github.com/kovrichard/portable-agent-layer/commit/5cbc8c974ebd07799c900afb5ce21fd3808b5e06))
* ship PAL's auto mode rules to every Claude Code user ([a310084](https://github.com/kovrichard/portable-agent-layer/commit/a310084d15761ac4869e6edfcc737ca6185757c0))
* signed membership log with roles for team memory ([7d78abb](https://github.com/kovrichard/portable-agent-layer/commit/7d78abbe29760d8cfff4c860c12bbff8222cb2ab))
* **silver:** add the silver layer, with machine names as its first table ([bc4e3b8](https://github.com/kovrichard/portable-agent-layer/commit/bc4e3b813c75c627f3b834978935cecdab5d6454))
* **silver:** extend a month by the appended lines alone ([705dd2c](https://github.com/kovrichard/portable-agent-layer/commit/705dd2c7b932ff891aa08625d384ce27d72f8e2c))
* **silver:** verify stored months against a build from bronze ([2768236](https://github.com/kovrichard/portable-agent-layer/commit/2768236a466ab70bca8f799066ba1c8e4523e24b))
* **skills:** a written pass bar for regex skill triggers ([443fa2e](https://github.com/kovrichard/portable-agent-layer/commit/443fa2e82d2c5734d19cb292d49f6caa3292acc9))
* **skills:** hint a skill without triggers only on its name, never on words from its description ([4c82ded](https://github.com/kovrichard/portable-agent-layer/commit/4c82dedd4ee584a137905755a6e3bf5eff313746))
* **skills:** keep each PAL skill description within 160 chars, and warn past that budget ([4ac365d](https://github.com/kovrichard/portable-agent-layer/commit/4ac365d13a523a33ebd3f58d3d27eaf0651c2ce1))
* **skills:** log each skill hint and show how often hints are taken ([273de3e](https://github.com/kovrichard/portable-agent-layer/commit/273de3e2fc0df7f0675b89921a64fa1e9032315e))
* **skills:** regex skill triggers, in shadow, with a backtest ([ee77650](https://github.com/kovrichard/portable-agent-layer/commit/ee77650540b556abfdf435a0119d3a1f66c41687))
* stamp ticket, decision and project events for the team as they are written ([2e42b2f](https://github.com/kovrichard/portable-agent-layer/commit/2e42b2f2caba9c2bc33c56c2bf67d43d46521973))
* taking read from a member replaces the team key ([7d5dc02](https://github.com/kovrichard/portable-agent-layer/commit/7d5dc022567ab71305d36fea7a7c0f00fe10f4d3))
* team bronze and silver with epochs, sealed signed streams and repair ([6967e66](https://github.com/kovrichard/portable-agent-layer/commit/6967e662d517851eee0182d4c8bef8d1fdcab065))
* team membership log in team bronze, and share texts read through silver ([91c9bbf](https://github.com/kovrichard/portable-agent-layer/commit/91c9bbfa871c7dc2094227e30a097f9b12b2ac9c))
* team share rules and a shadow preview of what the team would get ([7743470](https://github.com/kovrichard/portable-agent-layer/commit/77434707a22a8203e063d7e5b367c7708e5dffc6))
* team silver, so team skills read a kept table instead of the raw streams ([a072730](https://github.com/kovrichard/portable-agent-layer/commit/a0727305976c67b97a1d2120b9c0567b91eaecd3))
* team skills and subagents with per-member approval and a shadow change judge ([168a354](https://github.com/kovrichard/portable-agent-layer/commit/168a354fd29d5166fd57b1b929ce6be4786f9c9f))
* team sync runs in the background and every team skill or subagent change waits for approval ([26b41de](https://github.com/kovrichard/portable-agent-layer/commit/26b41de105b608acef9ef463ebbdb8414d07d5cd))
* **tickets:** a required short title, and every new ticket belongs to a progress node ([3901efe](https://github.com/kovrichard/portable-agent-layer/commit/3901efe78342fac631d71c9c5b253fd86e1b45a8))
* trace each dyepack hit to the session and tool calls that leaked it ([922ab4f](https://github.com/kovrichard/portable-agent-layer/commit/922ab4fb6896973ee7dd3ff9a65939530c223463))
* **usage:** read pal cli usage from silver, with a split by machine ([d6ee60f](https://github.com/kovrichard/portable-agent-layer/commit/d6ee60f8ebcb26606967f1833fe9f652ba146ec4))
* **usage:** read PAL's own inference from silver ([ef41793](https://github.com/kovrichard/portable-agent-layer/commit/ef41793a5ba2619246eb951e105c8f8c1695e843))
* **wrapped:** redesign pal cli wrapped for the terminal and split skills by origin ([092fc3c](https://github.com/kovrichard/portable-agent-layer/commit/092fc3c0812b6a10dded8922ecec0e48cb2936c3))
* **wrapped:** tell one machine's year with --machine, and split the year by machine ([1a36ffa](https://github.com/kovrichard/portable-agent-layer/commit/1a36ffa6a7610a7ec0a64adf57fed4ef95a69fed))

### Performance Improvements

* **cost:** date the leaderboards' hours once per report ([ae437ea](https://github.com/kovrichard/portable-agent-layer/commit/ae437ea091a4cad4cec589d84657bc80e898f005))
* **patterns:** read a project-activity silver table and date each quarter hour once ([dfb2b94](https://github.com/kovrichard/portable-agent-layer/commit/dfb2b943c11db379f44f9272f6e29a643990c42c))
* **settings:** read settings once per PAL home, not once per lookup ([efa5f7e](https://github.com/kovrichard/portable-agent-layer/commit/efa5f7e317c85e6932271eb1d7c704e579283eda))
* **silver:** backtest compactions from silver ([ec3acd4](https://github.com/kovrichard/portable-agent-layer/commit/ec3acd405f8df4a2bf91a3acaffdc0038e783cb6))
* **silver:** build every table from one chunked scan that parses only wanted lines ([150cc19](https://github.com/kovrichard/portable-agent-layer/commit/150cc199598d55d5c934ce0fe4013296018aeed1))
* **silver:** extend four more tables by their appended lines ([affdc14](https://github.com/kovrichard/portable-agent-layer/commit/affdc1419fa693ddfbdcb8ea1bf99f068964c173))
* **silver:** keep aggregates where readers only aggregate, and rows only for recent days ([310afd8](https://github.com/kovrichard/portable-agent-layer/commit/310afd898289a739aa199baeaade71b0aff4a5e3))
* **silver:** read doctor runs, bug signals and session ends from silver ([f4f92c9](https://github.com/kovrichard/portable-agent-layer/commit/f4f92c90e9d44536ee362d9cf2b6b7cdd67417ad))
* **silver:** read syncs, heartbeats, bindings and calibration from silver ([0014848](https://github.com/kovrichard/portable-agent-layer/commit/0014848a90520a4959625cfc1a2d69ba01ba6113))
* **silver:** read the context footprint and ALGORITHM report from silver ([9865d51](https://github.com/kovrichard/portable-agent-layer/commit/9865d51b5061872786c4bf528558138f34dd89a2))
* **silver:** replay ALGORITHM runs from silver instead of a cache file ([4e1375d](https://github.com/kovrichard/portable-agent-layer/commit/4e1375df118cb7c1bdf3e8cf05ee2529dbea88dc))
* **silver:** sum run stats from silver ([4adc714](https://github.com/kovrichard/portable-agent-layer/commit/4adc714b3e09393c38fc9a8c8d0cc5bc75c55079))
* **wrapped:** read a wrapped-events silver table ([b4da823](https://github.com/kovrichard/portable-agent-layer/commit/b4da823101e95720d0cd655c3611c7058e6b892a))

# [0.118.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.117.0...v0.118.0) (2026-11-29)

### Bug Fixes

* **auto-update:** run the detached update from the PAL home ([e0f664f](https://github.com/kovrichard/portable-agent-layer/commit/e0f664fc62beffc91e48a020cd936423135c83a5))
* **bronze:** append to the import log instead of rewriting it ([428ece2](https://github.com/kovrichard/portable-agent-layer/commit/428ece296fbca455bae140c2cd77796fee384cda))
* **bronze:** remove eventLog.enabled, so no setting turns bronze off ([a4074f5](https://github.com/kovrichard/portable-agent-layer/commit/a4074f5885ff435d6a4021003cc9be165116e641))
* **cli:** change settings through pal cli, each change recorded in bronze ([e9c9426](https://github.com/kovrichard/portable-agent-layer/commit/e9c94263bd5cece819a12b374a4a4ee048ad5b86))
* **collect:** open the immutable database with URI parsing on every platform ([b652600](https://github.com/kovrichard/portable-agent-layer/commit/b652600c8f77b15c7bd8f6a7fe474d89bc6f6ddd))
* **collect:** read a WAL database whose writer removed its -wal file ([20a40b3](https://github.com/kovrichard/portable-agent-layer/commit/20a40b3d04f6bbabd2a02d484d4971098e23eb5b))
* **doctor:** a project not checked out here is no longer a warning ([69eeead](https://github.com/kovrichard/portable-agent-layer/commit/69eeead31274fb45b6e69a0c270175d95b916a60))
* **doctor:** say the data moves are needed for 1.0, not that 1.0 will refuse to start ([73bc92f](https://github.com/kovrichard/portable-agent-layer/commit/73bc92f60f2d96206c628d7a324485047a6d0153))
* **events:** keep an event when the process's folder was removed ([626c121](https://github.com/kovrichard/portable-agent-layer/commit/626c121e07f91b650f1ca72483ee038453aa9a51))
* **events:** name the hook part in hook_run, so two parts of one hook tell apart ([8183dba](https://github.com/kovrichard/portable-agent-layer/commit/8183dba4c2f0aac6c52f7dd9e966d83ba2b855d4))
* **hooks:** end a session within Claude Code's SessionEnd budget ([33d8f27](https://github.com/kovrichard/portable-agent-layer/commit/33d8f27fccca373d8a4c437a69e2a2c91558ff81))
* **hooks:** run Cursor hooks from the workspace it names ([95d1d71](https://github.com/kovrichard/portable-agent-layer/commit/95d1d71d65f3b54996009bb0c2e3c603ab05fc16))
* **identity:** restamp a registry entry only when it changes ([9a468ce](https://github.com/kovrichard/portable-agent-layer/commit/9a468ceabbf37aa043a4e21fb22f5fbf79cb5444))
* **install:** recognise PAL hook commands written with backslashes ([5de9d04](https://github.com/kovrichard/portable-agent-layer/commit/5de9d04a37b66fdda9bc109f0df046517d60c8af))
* **knowledge:** answer the review queue by appending, not rewriting it ([f5d62c9](https://github.com/kovrichard/portable-agent-layer/commit/f5d62c990a26273fe4a5f919a9b2e55f35d879b0))
* **login:** check the claude login with the token from PAL's .env ([9c9b208](https://github.com/kovrichard/portable-agent-layer/commit/9c9b208a205dc81985e72cfe850ce9626636501b))
* **migrate:** name the files that changed under a refused backup ([18472f6](https://github.com/kovrichard/portable-agent-layer/commit/18472f6ad016dbefd92e33be124208de291e721a))
* **migrate:** remove the learned stores no PAL reads any more ([184a5a3](https://github.com/kovrichard/portable-agent-layer/commit/184a5a34af9c9db4fa2732d1aaeba12479cdc63b))
* **migrate:** remove the state files no PAL reads any more ([da4654b](https://github.com/kovrichard/portable-agent-layer/commit/da4654b51c5d6591a193a148c3a418d50ca992a3))
* **migrate:** v19 waits until the home has moved its stores into records/ ([64fe853](https://github.com/kovrichard/portable-agent-layer/commit/64fe853a524d71cb87cf6615cca10245af9ac54f))
* **migrate:** v6 copies parked history too, and leaves it parked ([edb24f8](https://github.com/kovrichard/portable-agent-layer/commit/edb24f8acee7ff82f0aa4aa858f0ce44a56e4e04))
* **opinions:** append a rule candidate's new proof instead of rewriting the file ([4377cbb](https://github.com/kovrichard/portable-agent-layer/commit/4377cbb1b51e0806d08bbe2d57976c5c5a43b86b))
* **opinions:** keep the labelled turns append-only ([d3e2645](https://github.com/kovrichard/portable-agent-layer/commit/d3e26456fd4f0ce14db9c7f0c7e68d45a233cf38))
* **progress:** keep a session's nodes in its project's scope from any worktree ([0e4d47e](https://github.com/kovrichard/portable-agent-layer/commit/0e4d47e70cf98eb57243f8a36fac35be2558141f))
* **progress:** keep parked history when a project adopts it ([e08747e](https://github.com/kovrichard/portable-agent-layer/commit/e08747ed0371a2e5a30c0b5cd4ad8468d0e4179f))
* **progress:** record a worktree removal git refuses, and log a failed PR check ([b999dca](https://github.com/kovrichard/portable-agent-layer/commit/b999dca0068b3a4185e5dc92da644dc64f5b6df6))
* **projects:** keep per-turn activity off the synced project files ([22bf77e](https://github.com/kovrichard/portable-agent-layer/commit/22bf77eb26fbfdd91dcce91be5149947947cc9a4))
* **projects:** log every binding change and point a renamed project at its folder ([7e3ad9c](https://github.com/kovrichard/portable-agent-layer/commit/7e3ad9c3c68273cdadefa343f74794973cb8d0c8))
* **projects:** rebuild bindings.json from bronze and manage it through pal cli ([22ba14b](https://github.com/kovrichard/portable-agent-layer/commit/22ba14be3cd6fcdb3c0b8de57b9cc96eab5c4dcb))
* **projects:** unbind a project and report bindings no project carries ([6d87aa8](https://github.com/kovrichard/portable-agent-layer/commit/6d87aa8612a9849ad5409547bb886f18fdd54744))
* **projects:** wait for the records layout before recording bindings ([38e4b05](https://github.com/kovrichard/portable-agent-layer/commit/38e4b05a67e51e61954f7558c1ec4a2068bf5558))
* **report:** name the commit of a repo checkout in the environment ([e40e1e7](https://github.com/kovrichard/portable-agent-layer/commit/e40e1e761b4594bd5e370972d796dfa65cf1e8fd))
* **report:** name the PAL version row in the environment block ([e4bbeb4](https://github.com/kovrichard/portable-agent-layer/commit/e4bbeb4b0025c82ee1ab2558393e7f0eb7112af8))
* **scout:** enforce read-only by giving the scout no shell on any agent ([e71ca4e](https://github.com/kovrichard/portable-agent-layer/commit/e71ca4ee8e85d386b61d08c06551f11f8f7637a4))
* **scout:** route every judgment-free search to the scout, anywhere on the machine ([be213e2](https://github.com/kovrichard/portable-agent-layer/commit/be213e24723660ce1367dea63a36dd10dc73760f))
* **security:** match protected paths case-insensitively ([a63e906](https://github.com/kovrichard/portable-agent-layer/commit/a63e906c7cf22269bdd2d7d963d5bea4db6e1831))
* **security:** match protected paths in their comparable form ([d54165f](https://github.com/kovrichard/portable-agent-layer/commit/d54165fd3110cb8d538bd0f36f5573d52a71e5d1))
* **security:** name the pal cli command that manages a refused path ([e69204c](https://github.com/kovrichard/portable-agent-layer/commit/e69204c7d984d3912224fa23e5025bb988956659))
* **security:** protect the whole PAL home and refuse only shell writes ([f57810e](https://github.com/kovrichard/portable-agent-layer/commit/f57810e154d8c49163a4974635030c1ed7cc0009))
* **security:** show a refused path as the user spelled it on Windows ([8e17d04](https://github.com/kovrichard/portable-agent-layer/commit/8e17d04e3f774f92c84f8c34e72897157f4609ba))
* **settings:** make the schema complete and self-documenting ([b6c6349](https://github.com/kovrichard/portable-agent-layer/commit/b6c6349b6b09865a366d64657b9efcefb06de402))
* **state:** keep machine state in ~/.pal/state, never exported ([e112e8e](https://github.com/kovrichard/portable-agent-layer/commit/e112e8e243eb6c116c6add7d1c32cfd7efd26385))
* **state:** keep the agenda, goal links, counts and synthesis in the cache ([a766f91](https://github.com/kovrichard/portable-agent-layer/commit/a766f91f7e1798bd3b3217c2cec5b245ec48c18c))
* **state:** keep the reaction audit's samples and mark with the adaptation data ([fce1da1](https://github.com/kovrichard/portable-agent-layer/commit/fce1da19b12f53bc7f1b5632b596672dc855aab1))
* **state:** read legacy project files from memory/state/progress without creating state/ ([7ee3947](https://github.com/kovrichard/portable-agent-layer/commit/7ee3947e0dc0717ace6c1f2c8619bcc54b0a0147))
* **statusline:** count open ISCs from the ticket log ([e1ce06a](https://github.com/kovrichard/portable-agent-layer/commit/e1ce06a2e40561540094d9511ee88f5c9dd7a4d0)), closes [#391](https://github.com/kovrichard/portable-agent-layer/issues/391)
* **statusline:** find the cwd's project through the bindings for the open-ISC count ([a5ef9f6](https://github.com/kovrichard/portable-agent-layer/commit/a5ef9f639b390e01e7293cb32129daa5390b0ad0))
* **statusline:** install a launcher that runs the package's statusline script ([591c594](https://github.com/kovrichard/portable-agent-layer/commit/591c59447abd95134dd0c3b0c41970e3243eeb2e))
* **statusline:** measure context against Claude Code's autoCompactWindow setting ([ce13542](https://github.com/kovrichard/portable-agent-layer/commit/ce1354289320da8934b02d85051137626ea78fab))
* **statusline:** run the Windows status line by its absolute path ([3a44f15](https://github.com/kovrichard/portable-agent-layer/commit/3a44f1583d208f98db20366f3cfb6a0dfd8f7c70))
* **stop:** stop writing counts.json, which nothing reads ([edaec46](https://github.com/kovrichard/portable-agent-layer/commit/edaec4641d1fa25a76729d6ba5fe9ecaec282919))
* **sync:** a joining machine's own actor is an alias, not a quarantined file ([fea05d2](https://github.com/kovrichard/portable-agent-layer/commit/fea05d220414275ba93393bf3a0340c4b5f62363))
* **sync:** keep the opinions digest on its machine ([9d2ed9b](https://github.com/kovrichard/portable-agent-layer/commit/9d2ed9b76c4213963e6fa2d7c5eac2e9c5b29ec0))
* **sync:** keep the reaction samples on their machine ([8a720ed](https://github.com/kovrichard/portable-agent-layer/commit/8a720ed58d84fc49f04b235f4fa181aab0a74478))
* **sync:** keep the sync's state in the install's own state folder ([7fde5be](https://github.com/kovrichard/portable-agent-layer/commit/7fde5be44eb9b583c227c7e69dccb30f2cb98d5e))
* **sync:** keep the zip library off the sync command's import path ([9569963](https://github.com/kovrichard/portable-agent-layer/commit/9569963f333f06cbed085d10d851a928903a1522))
* **sync:** quote the store in the printed join command ([6aa4bfc](https://github.com/kovrichard/portable-agent-layer/commit/6aa4bfc9fe60882b8ddeb0dc0204f82cf0cc078a))
* **sync:** say the first join yields to the account, and warn about unmerged copies ([8486ff2](https://github.com/kovrichard/portable-agent-layer/commit/8486ff23216d9d07ce59ee3ba8a5eba946a2f692))
* **sync:** skip files already in step before fetching their key and path ([769f0fc](https://github.com/kovrichard/portable-agent-layer/commit/769f0fc8722b556cd295fcb37026fe194e026694))
* **test:** load paths.ts only after the test home is set, so Windows sees one home ([d0d82f8](https://github.com/kovrichard/portable-agent-layer/commit/d0d82f8a9d798d208f32e68f7126fdb1c0061da0))
* **test:** make the user's real home unreachable from every test ([52a8a51](https://github.com/kovrichard/portable-agent-layer/commit/52a8a51bdad167b4fdef456ef76a6948fff4197b))
* **test:** write the opencode V2 ordinary file outside the PAL home ([0013978](https://github.com/kovrichard/portable-agent-layer/commit/0013978fad4169380c5293b8c95a91040de322a0))

### Features

* **calibrate:** label judgments blind on a Calibrate page and score them ([bf5dec3](https://github.com/kovrichard/portable-agent-layer/commit/bf5dec31ae0b51dbbe4115af7ec6e47112c8cd8b))
* **calibrate:** mark cards the user sent while the reply was still being written ([23cf5d1](https://github.com/kovrichard/portable-agent-layer/commit/23cf5d151acb8d2c1fa3610d884ef549a5f79f55))
* **cli:** move the README's command notes into each command's help ([7fa79fc](https://github.com/kovrichard/portable-agent-layer/commit/7fa79fc484592310cdea8ab5eee5c5150a133745))
* **cli:** ship the command tree as assets/cli/commands.json for the docs site ([f06062e](https://github.com/kovrichard/portable-agent-layer/commit/f06062ea99e0651c47251458aba1efc32623b4d7))
* **control-room:** adopt the landing page's look and polish calibrate ([a154375](https://github.com/kovrichard/portable-agent-layer/commit/a15437503687f9ecdb35e4c3a941f3bf49a821d8))
* **identity:** adopt another install's actor and keep the old id as an alias ([86f97bd](https://github.com/kovrichard/portable-agent-layer/commit/86f97bda6cbaf951205a2c24ae077f03792ab2ee))
* **inference:** run background inference on opencode 2 ([cb8c2d8](https://github.com/kovrichard/portable-agent-layer/commit/cb8c2d8aff653d0faa69ab98cc20574c374761d1))
* **migrate:** v17 moves machine state from memory/state to state/ ([0feb384](https://github.com/kovrichard/portable-agent-layer/commit/0feb384f2d5bc95e9e94bcd76f3ebe4a1a6d6c1e))
* **opencode:** load the PAL plugin on opencode 2 alongside opencode 1 ([9af47fb](https://github.com/kovrichard/portable-agent-layer/commit/9af47fb999be16d24c6b72a26890b2508004f310))
* **opinions:** keep the adaptation rules in an append-only log ([289734d](https://github.com/kovrichard/portable-agent-layer/commit/289734d9f26e9e934cb34d8691787725d0454f5c))
* **progress:** a finished node offers the tickets it worked on for closing ([a4b8974](https://github.com/kovrichard/portable-agent-layer/commit/a4b8974358133a74eff8939b4287ef84428b4fda))
* **progress:** propose closing a ticket a merged PR closes or a finished node links ([0f16d42](https://github.com/kovrichard/portable-agent-layer/commit/0f16d42ef17e3188f51e765e7fa234f83bb6c3d4))
* **projects:** give new tickets four random characters instead of the next number ([6650691](https://github.com/kovrichard/portable-agent-layer/commit/66506914e41e3f0fde5e93411d07cc5aa26c9a61)), closes [#k7m2](https://github.com/kovrichard/portable-agent-layer/issues/k7m2)
* **projects:** keep every ticket change in bronze and show the nodes that worked on a ticket ([ba2f697](https://github.com/kovrichard/portable-agent-layer/commit/ba2f69739827721e64f3a6ba4ee893ac5178d6ef))
* **projects:** keep tickets in an append-only log beside ISA.md ([03cba2b](https://github.com/kovrichard/portable-agent-layer/commit/03cba2b82cb67198415f9e0c679018ef7ce1cbcc))
* **projects:** move old ISA ticket lines into the log on install ([d1d58df](https://github.com/kovrichard/portable-agent-layer/commit/d1d58df310a9df6b7f516f2a7874c573f246310d))
* **projects:** start a background sync when an ISC command changes a ticket ([1a04ee4](https://github.com/kovrichard/portable-agent-layer/commit/1a04ee4a13c54229416543265452d9c3bd91cd7c))
* **projects:** sync after a control-room ticket change, and drop prune-isc ([70a7a4b](https://github.com/kovrichard/portable-agent-layer/commit/70a7a4b8e0ce8910c67fd5cb0102347559a48156))
* **report:** a visible closing line, and a workflow that labels such issues ([0b8818e](https://github.com/kovrichard/portable-agent-layer/commit/0b8818e4b444a6884f27986966b0c9b73e87ff7b))
* **report:** anonymous upstream reports about bugs in PAL itself ([9736d18](https://github.com/kovrichard/portable-agent-layer/commit/9736d18d61c346c682d887f5d804996c3773a497))
* **report:** judge PAL-bug messages in shadow mode ([6829cc8](https://github.com/kovrichard/portable-agent-layer/commit/6829cc8fd2e3be996d7668389eb514153306c2b4))
* **report:** keep each judged message with its verdict, and list signals ([05dad73](https://github.com/kovrichard/portable-agent-layer/commit/05dad736ae375d6bf1af865f57f07b47b4da8f94))
* **report:** log every doctor run and flag a check that stays failed ([8e33fd9](https://github.com/kovrichard/portable-agent-layer/commit/8e33fd9fac29b388018307b9ab074102a4d914be))
* **report:** send a report as a pull request with the committed fix ([6d15b64](https://github.com/kovrichard/portable-agent-layer/commit/6d15b64cf8e00d5cc75c477e05db8ff9b62eacf1))
* **rules:** record every rule decision as an event in bronze ([e163b81](https://github.com/kovrichard/portable-agent-layer/commit/e163b81c8ab066cadfd9e3ddca3b03814798586d))
* **sync:** an S3 blob store with a conditional put ([ad4dfc1](https://github.com/kovrichard/portable-agent-layer/commit/ad4dfc14d755b97273808fe99e788c5760554861))
* **sync:** end-to-end encryption primitives for hosted memory ([2219105](https://github.com/kovrichard/portable-agent-layer/commit/2219105fbe3bcaaeb0a093cf5ecaf0759ccef365))
* **sync:** name the store with --store instead of --dir ([933f4a9](https://github.com/kovrichard/portable-agent-layer/commit/933f4a93a4b88141ee2fda2fb0673793a6ae5900))
* **sync:** read AWS credentials from the shared AWS files ([2b2b306](https://github.com/kovrichard/portable-agent-layer/commit/2b2b306f2f1fc42ce1fa406a57556444c6e2cca2))
* **sync:** set up, join with the recovery key, and sync on its own ([27d540d](https://github.com/kovrichard/portable-agent-layer/commit/27d540dd949056c71960bf99b02ed8ee098b7743))
* **sync:** show sync progress in the CLI and problems on the statusline ([6208939](https://github.com/kovrichard/portable-agent-layer/commit/62089393d925141d11be170f6fec0bfd90ba7ae3))
* **sync:** sync loop between two homes through a blob store ([8e6ac28](https://github.com/kovrichard/portable-agent-layer/commit/8e6ac28a380cbf58804b43472f775fac3b4b59a2))
* **sync:** sync through S3 with --store s3://bucket/prefix?profile=name ([8ff7219](https://github.com/kovrichard/portable-agent-layer/commit/8ff721943320be5fd4ef3540a9d467250d379643))

# [0.117.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.116.0...v0.117.0) (2026-11-26)

### Bug Fixes

* **agents:** let the read-only scout share the main checkout ([a58f567](https://github.com/kovrichard/portable-agent-layer/commit/a58f5672787242b02006183785f4daea43b10793))
* **backup:** leave transcript hand-off files out of the export ([5b281ad](https://github.com/kovrichard/portable-agent-layer/commit/5b281adbc384ebb2e7ba61b26d239b0d24895e57))
* **bronze:** copy a closing session's transcript in its own process ([9367a7a](https://github.com/kovrichard/portable-agent-layer/commit/9367a7a1d0e8fc49efa4edf64c70d02ff80960f7))
* **bronze:** keep the ledger out of the CLI's startup imports ([57ff498](https://github.com/kovrichard/portable-agent-layer/commit/57ff49830a10e2d9b3b8867c889319ae7cdf803a))
* **bronze:** record the session on ratings and reflections ([9b48778](https://github.com/kovrichard/portable-agent-layer/commit/9b48778447ccade1cd69f6deab7d01f728b8780c))
* **ci:** release with Node 26, which semantic-release 26 requires ([4198a35](https://github.com/kovrichard/portable-agent-layer/commit/4198a354d77325239756bac471f37b92887b6c50))
* **claude:** turn on the pal-notice band on install ([81f9e17](https://github.com/kovrichard/portable-agent-layer/commit/81f9e174b7422aecb5907f8e151e1936bfdc12b3))
* **collect:** log a Claude denial once, however many transcripts copy it ([c4c3868](https://github.com/kovrichard/portable-agent-layer/commit/c4c38682e03b78528a5669852a09cd0d8efea9f1))
* **collect:** log a Claude model call once, however many transcripts copy it ([584297f](https://github.com/kovrichard/portable-agent-layer/commit/584297f34d726449ddd3948dd795eb77a87971d2)), closes [#375](https://github.com/kovrichard/portable-agent-layer/issues/375)
* **dark-factory:** ask the PO before restoring a test edit ([2d22e4b](https://github.com/kovrichard/portable-agent-layer/commit/2d22e4b0ff45dc9aabdb22f94eb5f12a20dd87c5))
* **dark-factory:** let the unit-test writer read plan.md's example tables ([c74ae53](https://github.com/kovrichard/portable-agent-layer/commit/c74ae53a4bbb75a2fc4e26bf3b9f1969ac946161))
* **dark-factory:** open PRs with a short body instead of the whole spec ([d7339ea](https://github.com/kovrichard/portable-agent-layer/commit/d7339ea2beb8f1f22c78bc91c00bbe548210811b)), closes [#290](https://github.com/kovrichard/portable-agent-layer/issues/290)
* **dark-factory:** sum every per-test failure summary in the red check ([903e688](https://github.com/kovrichard/portable-agent-layer/commit/903e6881449d27d408122bd822c18484490c2dda))
* **dark-factory:** unit tests add failing stubs so compiled tests count ([1cca26e](https://github.com/kovrichard/portable-agent-layer/commit/1cca26eaee5094774383ae07dff76f4c03a6d42a))
* **deps:** move the playwright-core override to 1.65.0 to match playwright ([95b20a6](https://github.com/kovrichard/portable-agent-layer/commit/95b20a6204c877325278730d143f3ba107f510a3))
* **doctor:** clear a rejected Claude login once a background call logs in again ([e08d9c7](https://github.com/kovrichard/portable-agent-layer/commit/e08d9c7517dd5b6246bb959e8a5c9989d8e5be7c))
* **gates:** keep Biome's scanner out of node_modules ([0bc9561](https://github.com/kovrichard/portable-agent-layer/commit/0bc9561b444b7648001d4bee232a33067f23a4c1))
* **hooks:** ignore pre-compaction usage in the context warning ([db91275](https://github.com/kovrichard/portable-agent-layer/commit/db91275f5e4589d0468ae84988d1c3581e4acc53))
* **inference:** put the canInfer doc comment back on canInfer ([87802cf](https://github.com/kovrichard/portable-agent-layer/commit/87802cf8f159671d1ddb99dfeae5bbb146d07c8f))
* **install:** stop linking skills that no longer ship ([702e085](https://github.com/kovrichard/portable-agent-layer/commit/702e085b682758cc5ee499d156b5a43a2faf1982))
* **migrate:** a move waits 20 s of quiet, not 5 min ([c0d23b1](https://github.com/kovrichard/portable-agent-layer/commit/c0d23b1cb487bdf4d6117923d978756ec4a7d1a2))
* **migrate:** list v11's backup entries in name order ([a9eb0b8](https://github.com/kovrichard/portable-agent-layer/commit/a9eb0b81b5fcdf71c45e04d7765fc04f624a4498))
* **migrations:** keep project and unbound history out of records/ ([b0428cf](https://github.com/kovrichard/portable-agent-layer/commit/b0428cfc13058b9283a3f02062109ac7a370d5dd))
* **migrations:** undo puts back empty folders, and v11 names its manifest ([8c86e74](https://github.com/kovrichard/portable-agent-layer/commit/8c86e74806425682b7c2ae045f3da770f224e287))
* **package:** ship the runner patch with the package ([380cb51](https://github.com/kovrichard/portable-agent-layer/commit/380cb51456330475ba72a419d170d41ebf9f2b99))
* **progress:** attach only the stop cwd's worktree; keep one another node holds ([7c93a29](https://github.com/kovrichard/portable-agent-layer/commit/7c93a295f19953cc66d3cfd1d2bbc232f6593c9e))
* **readme-sync:** check the environment variables the code declares ([5489185](https://github.com/kovrichard/portable-agent-layer/commit/5489185d22cdef91acf1b705a66f4b202ae8b3c3))
* **rule-review:** point to the rule commands, not the removed opinion skill ([921e701](https://github.com/kovrichard/portable-agent-layer/commit/921e70179bb6d663cda309fb134ccefb776202c4))
* **safety:** rotate a minimum run's lens on logged rounds ([502e4f4](https://github.com/kovrichard/portable-agent-layer/commit/502e4f4dbae270d70dbdcd791aacca7384400edc))
* **statusline:** drop the sig rating reading ([4c9cae6](https://github.com/kovrichard/portable-agent-layer/commit/4c9cae60281f698e02325f29cd493725ebf7f735))
* **test:** give each mutation worker its own test homes ([c685efc](https://github.com/kovrichard/portable-agent-layer/commit/c685efcf1d778ca0c64293c3d88de56c776415c1))
* **test:** keep husky out of the real repo during tests ([37f2ac1](https://github.com/kovrichard/portable-agent-layer/commit/37f2ac18135e587db4e2e63f630bd177ffa6ba06))
* **usage:** count judge_call events in PAL inference usage ([7f60843](https://github.com/kovrichard/portable-agent-layer/commit/7f6084314e26cbd369793d922f250e08ea6cd4e4))
* **usage:** match registered project paths on Windows regardless of case ([0dbce3a](https://github.com/kovrichard/portable-agent-layer/commit/0dbce3af71cd08b8375d66ab1c7d4374265c8f23))
* **usage:** name each call's project from its recorded cwd ([3e82db9](https://github.com/kovrichard/portable-agent-layer/commit/3e82db9f0e1088777d35baa5cf5b97753dea0f3a))
* **usage:** read judge_call events in one pass over the event log ([ede5e51](https://github.com/kovrichard/portable-agent-layer/commit/ede5e51129c2d4f176964ee4f2718af2e719c4ee))

### Features

* **bronze:** list every recorded store in a registry ([02eed9e](https://github.com/kovrichard/portable-agent-layer/commit/02eed9ecf1d58d1cc2025b0b2887fc45a9de7189))
* **bronze:** record permission denials as denied tool calls ([3bbe1c5](https://github.com/kovrichard/portable-agent-layer/commit/3bbe1c5c00276fa5e98044ad90c93da3f31d7f6d))
* **bronze:** record the injected context as text ([46d316d](https://github.com/kovrichard/portable-agent-layer/commit/46d316dc76a9c2f085de4db6cbffd8ba4b723a18))
* **bronze:** record the text a tool returns ([1c3257a](https://github.com/kovrichard/portable-agent-layer/commit/1c3257a32fdf79ef6a855154f315ba1fd0454046))
* **cli:** add pal cli judge for one judgment from a JSON request ([ca4a161](https://github.com/kovrichard/portable-agent-layer/commit/ca4a1611836b9498fd6f69140b68142812a7f669))
* **cli:** report ALGORITHM runs from the event log ([8e5b542](https://github.com/kovrichard/portable-agent-layer/commit/8e5b5424ee7faaff7d2d9cbacf42998d28510a24))
* **cli:** report the ALGORITHM run checks ([abdc5de](https://github.com/kovrichard/portable-agent-layer/commit/abdc5de729259878bb6d1c668dbed4672cb98031))
* **cli:** report when the agent's login expires ([e79e59e](https://github.com/kovrichard/portable-agent-layer/commit/e79e59ebbbd787c68681ce43b2c3ccde26e1b253))
* **cli:** start, log and end minimum runs ([8b14af8](https://github.com/kovrichard/portable-agent-layer/commit/8b14af899ad488032074b415fa2de3997755c3d3))
* **create-skill:** give every new personal skill a self-check section ([77face5](https://github.com/kovrichard/portable-agent-layer/commit/77face5f0969578f03cac4774346d09d4d2c2613))
* **create-skill:** improvements.md is a dated list applied only on approval ([d884447](https://github.com/kovrichard/portable-agent-layer/commit/d8844472779f1c67fe3b55269e5cc98f73e81edd))
* **dark-factory:** show step/planned before the role in the status line ([e71a9a5](https://github.com/kovrichard/portable-agent-layer/commit/e71a9a52c493ea789395d6484def4934f3c1928c))
* **doctor:** explain the owner-run moves and carry a notice to the status bars and context ([a7e02a5](https://github.com/kovrichard/portable-agent-layer/commit/a7e02a5f59455bc29f7de5d0678fca9202cf3688))
* **doctor:** report opinions left over from the old tracker ([8a31d95](https://github.com/kovrichard/portable-agent-layer/commit/8a31d9589ea73d84529b0b1697c148d76a0dd07b))
* **doctor:** summarise the report for the statusline ([42b74da](https://github.com/kovrichard/portable-agent-layer/commit/42b74dae1ef5b7da4052f0e7189733cca8aa095f))
* **events:** keep run-check verdicts on exempt turns ([b03d1f0](https://github.com/kovrichard/portable-agent-layer/commit/b03d1f02fd1bfc1dddf1170551920e679ca81020))
* **events:** record ALGORITHM run checks in shadow mode ([70aac4f](https://github.com/kovrichard/portable-agent-layer/commit/70aac4f823a75fe7368e281c2ee46c9646d9b518))
* **events:** record ALGORITHM runs and their verdicts in shadow mode ([1434381](https://github.com/kovrichard/portable-agent-layer/commit/1434381ab8b0c1a5048d23cb15641bf75e0dfe70))
* **events:** record the commit each prompt starts from ([d670cc5](https://github.com/kovrichard/portable-agent-layer/commit/d670cc56180afb9d408c6ae2560c5e857c2db6a9))
* **gates:** add lock:check so bun.lock cannot drift from package.json ([a4353fc](https://github.com/kovrichard/portable-agent-layer/commit/a4353fc712f0e71a377d4b97ef3744eaf9810d44))
* **hooks:** inject fresh repo state after every git command (ISC-120) ([83e6ca0](https://github.com/kovrichard/portable-agent-layer/commit/83e6ca01beee464999596069f72ee561c1291819))
* **inference:** record a rejected Claude login the moment it happens ([c2e96a1](https://github.com/kovrichard/portable-agent-layer/commit/c2e96a13584f1d04f63d38de0c07bf091fe1ffb0))
* **judge:** add judge() with System One and a small-tier fallback ([c69d93b](https://github.com/kovrichard/portable-agent-layer/commit/c69d93be182db1eee5e9517506c3c186ab8386bd))
* **memory:** keep machine caches and machine state off other machines ([51b1ed3](https://github.com/kovrichard/portable-agent-layer/commit/51b1ed36d6a7c756f15ca2ab0e063bbfbbde1905))
* **migrate:** move bronze to records/bronze/ (v16) ([101bb2e](https://github.com/kovrichard/portable-agent-layer/commit/101bb2e9050d9db9932824d3c72ae3ac97cdb451))
* **migrate:** move the work stores to work/ (v15) ([07312c2](https://github.com/kovrichard/portable-agent-layer/commit/07312c22cbd307c784a42357c8d8d011e5d9aa03))
* **migrate:** record every migration run in bronze ([6c8672f](https://github.com/kovrichard/portable-agent-layer/commit/6c8672f45cac990597fb17764ec456efe25450d9))
* **migrations:** add the safety machinery for moving recorded data ([1cbec94](https://github.com/kovrichard/portable-agent-layer/commit/1cbec940662b2dbae800596d704c0aba704450e4))
* **migrations:** back up, size and export every data folder, not only memory/ ([58d796d](https://github.com/kovrichard/portable-agent-layer/commit/58d796db3645930929ec1a45dcdc865da79ae06e))
* **migrations:** move raw transcripts to records/raw/claude, owner-run ([61fbd16](https://github.com/kovrichard/portable-agent-layer/commit/61fbd16ee34d402e27a9ee6770f3ffd4ea3a381a))
* **migrations:** move the recorded stores to records/<store>, owner-run ([286f3a1](https://github.com/kovrichard/portable-agent-layer/commit/286f3a1b1fe7bde2113202f557ee40c05ef4f640))
* **plugins:** add pal-notice, a band above the prompt with PAL's standing notice ([e2375cf](https://github.com/kovrichard/portable-agent-layer/commit/e2375cfe58d228a20528b79d90e16c2d568cf9f8))
* **safety:** hold a minimum run's agent until its floor ([0589000](https://github.com/kovrichard/portable-agent-layer/commit/0589000fe28c3b05d6423b6ac7b5821031cdf762))
* **safety:** refuse the agent's own early end of a minimum run ([0063e96](https://github.com/kovrichard/portable-agent-layer/commit/0063e969da0c4b2c48dadf71562325848f3b0252))
* **settings:** move memory/pal-settings.json to ~/.pal/settings.json, owner-run ([541ad0c](https://github.com/kovrichard/portable-agent-layer/commit/541ad0c2399c8dcfe21679db89ef811cf1040b9c))
* **settings:** rename the schema to settings.schema.json ([51110b3](https://github.com/kovrichard/portable-agent-layer/commit/51110b3a3b953b9a28bdc89b983e5a358479496d))
* **skills:** add pareto-analyze ([ea2f8cc](https://github.com/kovrichard/portable-agent-layer/commit/ea2f8ccf40fda841e5fe6e185d8b528100482e9d))
* **skills:** add the minimum skill ([2c63f80](https://github.com/kovrichard/portable-agent-layer/commit/2c63f802a1ea09e1e59f7b621b5b59dd42369c35))
* **statusline:** show one health line that points to the doctor ([e6ec2f9](https://github.com/kovrichard/portable-agent-layer/commit/e6ec2f961be8e289af5bcff526c535d6da7cee2c))
* **statusline:** show the active timebox, unattended or minimum run ([fdc4ab1](https://github.com/kovrichard/portable-agent-layer/commit/fdc4ab13fcfd1c4f1910fe0f320f64bc32dbc631))
* **statusline:** warn when the Claude login is about to expire ([a53478e](https://github.com/kovrichard/portable-agent-layer/commit/a53478edb36ccec58b88bf43707582bc2a37553f))
* **system-one:** shadow judgments for session status, entity pre-check and rule recurrence ([14ba337](https://github.com/kovrichard/portable-agent-layer/commit/14ba3377e8478f801484f9609e02d39ba68eff07))
* **update:** stay within the installed major; a new major needs pal cli update --major ([0eb8de1](https://github.com/kovrichard/portable-agent-layer/commit/0eb8de1a1c1ba7da9a15a6c7bb54c2f7985754f4))

### Performance Improvements

* **bronze:** read Claude transcripts as a stream ([6412d78](https://github.com/kovrichard/portable-agent-layer/commit/6412d7819747d9d6931556417d81062705aec91b))
* **consulting-report:** cache the template's tsc runs like the root ([4e83076](https://github.com/kovrichard/portable-agent-layer/commit/4e83076ab20e6dc2f4f76c49ad33b664d10732f4))

### Reverts

* **steering:** drop the fresh-git-status rule; the post-git hook covers it ([604856b](https://github.com/kovrichard/portable-agent-layer/commit/604856be7e6373698788a298db106c2c359499de))

# [0.116.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.115.0...v0.116.0) (2026-11-11)


### Bug Fixes

* **agents:** gate build-with-agents subagents by their factory role ([10ae8e3](https://github.com/kovrichard/portable-agent-layer/commit/10ae8e3304df15162967f36e4efa079ce2aa7091))
* **cli:** report worktree paths in the platform's own form ([bd2ec4f](https://github.com/kovrichard/portable-agent-layer/commit/bd2ec4fc6ff3d5a3150e5d5d642b0dcf97707bd7))
* **compaction:** label idle compactions from 52 minutes after the last call ([3c0ce9a](https://github.com/kovrichard/portable-agent-layer/commit/3c0ce9ab01bf46483e355cb9088b9a1d466c99cb))
* **compaction:** label no_context and check the threshold window on both sides ([a010cf7](https://github.com/kovrichard/portable-agent-layer/commit/a010cf765728f6de815979931a6e2c39854670ea))
* **compaction:** skip the idle shadow event when idleCompaction is off ([102c966](https://github.com/kovrichard/portable-agent-layer/commit/102c966ff50332f90f45a1112d236621d913a177))
* **consulting-report:** copy report sources without dependencies or build output ([0adb545](https://github.com/kovrichard/portable-agent-layer/commit/0adb545324bf03b86644c06e5de2b90afe1fafef))
* **context:** a language that cannot be started counts as not found ([75feed4](https://github.com/kovrichard/portable-agent-layer/commit/75feed4f48368d07633b88c9bea513ebc4083ce3))
* **dark-factory:** a re-plan resumes the build from the code step ([c77bb9f](https://github.com/kovrichard/portable-agent-layer/commit/c77bb9f1ef832f8a689d098797ecabcb7e902930))
* **dark-factory:** a running task's own prepare starts no second run ([354450d](https://github.com/kovrichard/portable-agent-layer/commit/354450d9650c946c706eb235f60faaa9ece68b1f))
* **dark-factory:** an unattended PO command, and roles that wait for their commands ([14ed48d](https://github.com/kovrichard/portable-agent-layer/commit/14ed48d42473131c20b139dad0d163f5990777ea))
* **dark-factory:** build-with-agents names the spec as a small task's code source ([0d0f835](https://github.com/kovrichard/portable-agent-layer/commit/0d0f8359e640d4d71408ea031c5a5b20f07b5571))
* **dark-factory:** build-with-agents passes role prompts verbatim and records them ([63f9a95](https://github.com/kovrichard/portable-agent-layer/commit/63f9a95ab2059d2823f85f319b7e464999248d84))
* **dark-factory:** count a failed check with the pre-rerun job link as pending ([cea8462](https://github.com/kovrichard/portable-agent-layer/commit/cea84626906d5854b5bef4e0ccd8028e17e70944))
* **dark-factory:** detect typist changes by tree id, not git status ([a45f770](https://github.com/kovrichard/portable-agent-layer/commit/a45f770654196cb0843895d3cfcf401ca9fd5596))
* **dark-factory:** drop stale-link tracking and stop when worktree HEAD is unreadable ([84659cb](https://github.com/kovrichard/portable-agent-layer/commit/84659cbbae7ecbad349e9c67e2b368917cfe6f53))
* **dark-factory:** ignore pre-rerun failed checks until their job links change ([2b33a19](https://github.com/kovrichard/portable-agent-layer/commit/2b33a1990eff5ceda5e3be521dee8b1327066490))
* **dark-factory:** include the PO tail's tokens in the estimate history ([4475977](https://github.com/kovrichard/portable-agent-layer/commit/447597725a4e0f1c576785a7a64a5b72f59d551c))
* **dark-factory:** keep prepare from restarting a ready task ([f1e0772](https://github.com/kovrichard/portable-agent-layer/commit/f1e077273a260158a061d30fd9803d59ec341794))
* **dark-factory:** keep the unattended PO prompt out of --allowedTools ([cefa593](https://github.com/kovrichard/portable-agent-layer/commit/cefa5934aa0042de611cd998b2d0ad7c725c969d))
* **dark-factory:** keep Windows paths verbatim in the po command ([7ea8270](https://github.com/kovrichard/portable-agent-layer/commit/7ea8270ded2a9f3ce935ee798a44c7511516b618))
* **dark-factory:** list only tasks the coach would have read as skipped, in one pass ([8720fd4](https://github.com/kovrichard/portable-agent-layer/commit/8720fd40018a712ad94c81a5be54e582a252afd2))
* **dark-factory:** log build-with-agents role runs, replies and review counts ([29fd786](https://github.com/kovrichard/portable-agent-layer/commit/29fd786152bd7ea9d9b1f0eb6a751e8f00cea643))
* **dark-factory:** name a missing working folder instead of a missing tool ([2146724](https://github.com/kovrichard/portable-agent-layer/commit/21467244edf7739ec506887cf58f1a858d47a481))
* **dark-factory:** re-plan when the spec changed since plan.md was written ([153d121](https://github.com/kovrichard/portable-agent-layer/commit/153d121e5ab3f7c2ca33b939d4edeb1dda291210))
* **dark-factory:** remove the stale result before the build lock is created ([4d6d9b5](https://github.com/kovrichard/portable-agent-layer/commit/4d6d9b56a5d9a70bd42803240ac564e6e9da7e4a))
* **dark-factory:** replan test writer must raise the failing count ([efd6484](https://github.com/kovrichard/portable-agent-layer/commit/efd6484b5a43a3264b5665206225e7f93f515b31))
* **dark-factory:** report a failed stuck status and drop unused lock pid ([30d9ed7](https://github.com/kovrichard/portable-agent-layer/commit/30d9ed75e54429ed4b1e06777126ca3e5a5a13c2))
* **dark-factory:** resume a first plan after tests proved red ([f524d37](https://github.com/kovrichard/portable-agent-layer/commit/f524d37c6523fbeee1df48144f5919d658e9c37c))
* **dark-factory:** resume the plan gate and unit typist after an interrupted run ([e4b8fc4](https://github.com/kovrichard/portable-agent-layer/commit/e4b8fc4958be6078da9f73eeb1e5a109f5a75ad2))
* **dark-factory:** retake the snapshot after a PO-ruled test fix ([c4c2c26](https://github.com/kovrichard/portable-agent-layer/commit/c4c2c268491869a19ca7d5dcd5d3e151e2b98978))
* **dark-factory:** roles load the repo's settings and the user's attribution ([1179904](https://github.com/kovrichard/portable-agent-layer/commit/11799046e170721135acbe397a353ad081b0b9eb))
* **dark-factory:** send a unit typist's no-rise back once ([cb6d9ea](https://github.com/kovrichard/portable-agent-layer/commit/cb6d9ea1444f0da181f96ec9ef465b2c11d358f9))
* **dark-factory:** skip tasks whose repo folder is gone in the coach ([839da6a](https://github.com/kovrichard/portable-agent-layer/commit/839da6a2563af24d9e5e5afeb515b7f7f46053da))
* **dark-factory:** treat only events without costUsd as cumulative ([e0e67a0](https://github.com/kovrichard/portable-agent-layer/commit/e0e67a0aaadec763e0a9181be300fbd13036d6e0))
* **dark-factory:** unit tests must raise the failing test count ([3f60e1c](https://github.com/kovrichard/portable-agent-layer/commit/3f60e1c088578f4d726779441ef8a187c9095784))
* fail install when the skills folder is missing and report unresolved skill links ([d552955](https://github.com/kovrichard/portable-agent-layer/commit/d5529556dd192c089d97e90abc2f6baaf3d1d5d2))
* **gates:** gate a factory role's StructuredOutput handback ([fb06571](https://github.com/kovrichard/portable-agent-layer/commit/fb0657189259bc4ebbe282382330682947da231c))
* **hooks:** keep transcript hand-off out of the OS temp folder ([30bb09c](https://github.com/kovrichard/portable-agent-layer/commit/30bb09c2a18b7a4aeea6fc4728b4e9f68c1b47b1))
* **hooks:** stop counting context from before the last compaction ([ba54b60](https://github.com/kovrichard/portable-agent-layer/commit/ba54b6016105b2bdaeb24f9638de7e18406f7c64))
* **hooks:** sweep each stale hand-off on its own ([06b43bf](https://github.com/kovrichard/portable-agent-layer/commit/06b43bfb7126304026b2b8aac575988103bf534c))
* **inference:** report a failed agent's JSON result instead of its raw reply ([fb1c6cc](https://github.com/kovrichard/portable-agent-layer/commit/fb1c6cc9aa5cf7f0fc30eeba65f0f273ad401389))
* **install:** count a failed step on the rail instead of threading failures ([3c19584](https://github.com/kovrichard/portable-agent-layer/commit/3c1958469460b54caa41487943ad77a3009fd235))
* **install:** fail the install when a skill or agent cannot be linked ([817bf6a](https://github.com/kovrichard/portable-agent-layer/commit/817bf6a558edeb26a686b48a74fa2321d7d14411))
* **interaction:** drop the default encoding argument from the tracks write ([df2a34f](https://github.com/kovrichard/portable-agent-layer/commit/df2a34f3b7b9e9ae0a8f950f14b95ad1229d110f))
* **interaction:** replace the session tracks file in one step ([b9afb22](https://github.com/kovrichard/portable-agent-layer/commit/b9afb22aae1a6e84920e1b29ec94ecdfa8f68c5b))
* keep hasRepoFolder private to corrections ([62678be](https://github.com/kovrichard/portable-agent-layer/commit/62678be1ae1dde534ce6f8afc0b623e0d3960a9c))
* leave the CI workflow to the test job's exact-versions check ([47baaf5](https://github.com/kovrichard/portable-agent-layer/commit/47baaf5bd59a73b1602065fffdcdbfc2d2501df5))
* **nextjs:** update version to fix RCE vulnerability ([18296bd](https://github.com/kovrichard/portable-agent-layer/commit/18296bda63ca5434066074d43bba4c6f8ad92735))
* **pdf:** make templates build again ([042640a](https://github.com/kovrichard/portable-agent-layer/commit/042640a5bc93666b5f08f871d3eaa51978b2834c))
* pin every dependency to an exact version and gate it ([b8324bd](https://github.com/kovrichard/portable-agent-layer/commit/b8324bde2ad162809b92bbc93e48bc97526278b5))
* pin the UI workspace and the floating playwright-core peer ([90098c9](https://github.com/kovrichard/portable-agent-layer/commit/90098c960e8168d797c8b1e1fd8c938b93acdf25))
* **rtk:** keep jq commands out of rtk's rewrite ([92a3d7b](https://github.com/kovrichard/portable-agent-layer/commit/92a3d7b4671fea154c06259e17abd2aedb1e4887)), closes [rtk-ai/rtk#4791](https://github.com/rtk-ai/rtk/issues/4791) [#1364](https://github.com/kovrichard/portable-agent-layer/issues/1364)
* **skills:** have agents read authoring guides instead of cat on ~ paths ([b65bda6](https://github.com/kovrichard/portable-agent-layer/commit/b65bda61ea71232e8bc80357330d9bda87162d96))
* **test:** give Bun.spawn children the test process environment ([751b560](https://github.com/kovrichard/portable-agent-layer/commit/751b560bc0a6d74b641f4062807a82317c4e8101))
* **test:** ignore huge test output in pdf tests ([e8d7ad5](https://github.com/kovrichard/portable-agent-layer/commit/e8d7ad52242b717062c7a7f01afbd3fad6eae773))
* **test:** keep a test run's temp files in a folder the run removes ([fcb9f47](https://github.com/kovrichard/portable-agent-layer/commit/fcb9f4736ef7dde4e4c99405d1040bab75e41be0))
* **test:** keep tests and their mutants out of the real factory home ([a3883d1](https://github.com/kovrichard/portable-agent-layer/commit/a3883d10731deaa4633b7c347772373871a11967))
* **test:** keep the env refresh test out of the real agent folders ([7005fa5](https://github.com/kovrichard/portable-agent-layer/commit/7005fa57f0f321dd508a72eee6fbc318ff9b52a0))
* **test:** keep the git-checkout suite out of Stryker's sandbox run ([5c61503](https://github.com/kovrichard/portable-agent-layer/commit/5c615033bec0edd8399a28e593bbf29db96c67fc))
* **test:** keep the repo-hooks suite out of Stryker's sandbox run ([418c25f](https://github.com/kovrichard/portable-agent-layer/commit/418c25fa9162227d5ea39c140a296a674bd23581))
* **test:** leave the temp folder before removing it so Windows can delete it ([49d95fd](https://github.com/kovrichard/portable-agent-layer/commit/49d95fd50e061a4e5c91eebb03e2ab6437282abe))
* **test:** say the temp folder is per test process in comments ([6a77a02](https://github.com/kovrichard/portable-agent-layer/commit/6a77a02c68fc936d5c246edad93c4258a68c50ca))
* **tests:** correctly save original version before mock is created ([5cd05fa](https://github.com/kovrichard/portable-agent-layer/commit/5cd05fa85ed5c408f4f2efab607517f107c82ead))
* **test:** stop the control room the server-cli suite leaves running ([fd872ad](https://github.com/kovrichard/portable-agent-layer/commit/fd872adb81423fb75e7f3a2b85d74ca3ea3d5f5c))
* **worktree:** let git finish removing a worktree and report a failed removal ([a6fa25f](https://github.com/kovrichard/portable-agent-layer/commit/a6fa25fcae4870e73ee83dd7c843db2686bbfc66))


### Features

* **cli:** pal cli worktree prune, and a repo-line hint for merged worktrees ([682bedd](https://github.com/kovrichard/portable-agent-layer/commit/682bedd58256941b893aa446f424762064c4ba04))
* **compaction:** return the threshold verdict and build the warning line ([2932ebd](https://github.com/kovrichard/portable-agent-layer/commit/2932ebd9ebaca04cf03587c82beae4b9db0de504))
* **compaction:** shadow compaction_near from Claude Code's compaction points and backtest it ([9d7ddab](https://github.com/kovrichard/portable-agent-layer/commit/9d7ddabf47b1c7301b461534b582f65122a68775))
* **consulting-report:** add --demo to generate-pdf ([c93303b](https://github.com/kovrichard/portable-agent-layer/commit/c93303bca41f427811cf2193fe1f0689aa03579f))
* **context:** tell every agent its OS and script languages ([4d301fa](https://github.com/kovrichard/portable-agent-layer/commit/4d301fa060987c70a5a7b9050816651394ea5295))
* **dark-factory:** a PO that settles every decision before the build ([3d033cf](https://github.com/kovrichard/portable-agent-layer/commit/3d033cf998ebcf273a4fa2f190b1c4f8b545e7c8))
* **dark-factory:** acceptance tests come from the spec alone, unit tests from the plan's tables ([3d305cd](https://github.com/kovrichard/portable-agent-layer/commit/3d305cdee702c76c8410ad9c92bfe207db225b59))
* **dark-factory:** add per-task stats report and costByRole ([81547a6](https://github.com/kovrichard/portable-agent-layer/commit/81547a6491c77ef6aff0fee9798c37a9fe32d0c5))
* **dark-factory:** build a task with the roles as subagents ([bb3ca28](https://github.com/kovrichard/portable-agent-layer/commit/bb3ca287c07850c22563b5561c705fa4d0a6f3a0))
* **dark-factory:** count a continued subagent's new messages only ([4853e54](https://github.com/kovrichard/portable-agent-layer/commit/4853e5419b6eae82eeac173977f3a9bd8a706fa0))
* **dark-factory:** fold the PO's post-run messages into their run in stats ([d93261d](https://github.com/kovrichard/portable-agent-layer/commit/d93261db63d839c8c3be392cd8468ff4b61f4cf9))
* **dark-factory:** gate plan.md against the spec before any code ([d1a6c78](https://github.com/kovrichard/portable-agent-layer/commit/d1a6c78381ee3e91553934c2e34b4f2e9c8b9c91))
* **dark-factory:** let the PO rule a wrong test for the test writer to fix ([e6c82c2](https://github.com/kovrichard/portable-agent-layer/commit/e6c82c2d504e8cc6fd97297e347b9e2a25f8f52d))
* **dark-factory:** let the spec exempt test files and guard every fix ladder ([f0b807d](https://github.com/kovrichard/portable-agent-layer/commit/f0b807dc9043edbceef534b8d4b1494a857e9588))
* **dark-factory:** log cost and tool calls on role_finished ([0965b7b](https://github.com/kovrichard/portable-agent-layer/commit/0965b7b30465e8ab93586ab61a3b8ec291cd3c25))
* **dark-factory:** log every handover between roles with its payload ([518a140](https://github.com/kovrichard/portable-agent-layer/commit/518a140b03c912137f89cdce855f13fa4d492dfd))
* **dark-factory:** log the PO session before run_finished ([57d84d9](https://github.com/kovrichard/portable-agent-layer/commit/57d84d91cecb28d185ecc1a835ef44e9958781ae))
* **dark-factory:** price transcripts per message with one shared table ([6d2f4e1](https://github.com/kovrichard/portable-agent-layer/commit/6d2f4e19f9297865a4a783fbc1240f3447f7877e))
* **dark-factory:** read CI at the pushed commit and rerun when a fix changes nothing ([c2944b5](https://github.com/kovrichard/portable-agent-layer/commit/c2944b50f5797918ed1e23d0b74dc6f42c8e6dcc))
* **dark-factory:** record build_joined when a build waits on a live worker ([d59990c](https://github.com/kovrichard/portable-agent-layer/commit/d59990c316f49e23bfa859404331ee569ad89c18))
* **dark-factory:** record the PO session's messages after run_finished ([ac84f2a](https://github.com/kovrichard/portable-agent-layer/commit/ac84f2aba53a671ab8b00b9c6628b5801bb6215d))
* **dark-factory:** remove the per-role spending caps ([ed7730e](https://github.com/kovrichard/portable-agent-layer/commit/ed7730eba785d837a8a47359472f247d41ce6065))
* **dark-factory:** restore test files the code step edited ([bb1342b](https://github.com/kovrichard/portable-agent-layer/commit/bb1342b9651b4aa382ff77d44be01da3366b11d3))
* **dark-factory:** resume a build at the last finished step ([6546793](https://github.com/kovrichard/portable-agent-layer/commit/6546793fa6f672fb37e741a64901153ae40c032f))
* **dark-factory:** run each role with DARK_FACTORY_ROLE set to its name ([eb6827a](https://github.com/kovrichard/portable-agent-layer/commit/eb6827a63c01efa5ddea9e93af21a5402c40346f))
* **dark-factory:** run roles without the repo's Claude Code hooks ([ec76766](https://github.com/kovrichard/portable-agent-layer/commit/ec767660aade322d799ea287f50292c7c8ae4985))
* **dark-factory:** run the build in a detached worker that outlives the session ([a33ec23](https://github.com/kovrichard/portable-agent-layer/commit/a33ec23085c22e32e114232406dd44a2521331ee))
* **dark-factory:** run the product owner on Fable 5.2 ([62be946](https://github.com/kovrichard/portable-agent-layer/commit/62be94696b679ba9b8e5f9f8024b79d8b799a3ca))
* **dark-factory:** send a PO-ruled test fix to the test writer ([2444ae6](https://github.com/kovrichard/portable-agent-layer/commit/2444ae6ba6ea6d443391f22fddf902b99f8f0e0d))
* **dark-factory:** send unplanned changed files to the PO before review ([3e200be](https://github.com/kovrichard/portable-agent-layer/commit/3e200be720486b609c172ee2cb4d342852e05e97))
* **dark-factory:** step commands a PO session can run one at a time ([0a2435a](https://github.com/kovrichard/portable-agent-layer/commit/0a2435a81e43d8ebd4a4b81613aa89e0f3a48051))
* **dark-factory:** subtract cumulative cost-less events in stats ([f988d86](https://github.com/kovrichard/portable-agent-layer/commit/f988d8693518acc4fd2ee5d6f22ea4b198e14f27))
* **factory:** record an estimate at start and the actual at the final status ([e21d6b3](https://github.com/kovrichard/portable-agent-layer/commit/e21d6b3a1845eb560a9b979e7d02cb7a6c9c3480))
* **hooks:** inject the compaction warning on predicted prompts ([8e06872](https://github.com/kovrichard/portable-agent-layer/commit/8e06872bfe5d31d02d3e2e2bb3ab1dd580bfa151))
* **hooks:** log a hook_run event for every PAL hook process ([bacf511](https://github.com/kovrichard/portable-agent-layer/commit/bacf511171576c2b39ea9ba24a0b020070de3dcf))
* **hooks:** record slurp checks in shadow mode ([0855c42](https://github.com/kovrichard/portable-agent-layer/commit/0855c423875f453dd590527fdaafd98475eea066))
* **learning:** forget only excludes from learning, keeps the text, and can be undone ([9ec06fb](https://github.com/kovrichard/portable-agent-layer/commit/9ec06fb753b93ddfcfdca89fa9d81b3d31560b9f))
* **learning:** read the evidence log through one API, with forget ([48c4cf7](https://github.com/kovrichard/portable-agent-layer/commit/48c4cf7ae97b566b4a2eae8557c2dd667e54b5a4))
* **models:** author skills and run the flagship tier on Fable 5.2 ([cd9c66c](https://github.com/kovrichard/portable-agent-layer/commit/cd9c66cd0015cd2389af60aa72a05f9250fd6c0a))
* **models:** price Claude Fable 5.2 ([f2ddbc6](https://github.com/kovrichard/portable-agent-layer/commit/f2ddbc6c30f0246aba767895525b5dc9e150fee3))
* **paths:** add isDirectChild for a direct entry of a folder ([6cf29db](https://github.com/kovrichard/portable-agent-layer/commit/6cf29db849feed9ebd63b16a41c45c7a692258c6))
* **progress:** the tree tracks worktrees and removes them when done ([427d897](https://github.com/kovrichard/portable-agent-layer/commit/427d8971153d1d2b4f2440f9a4b5d8a1988b433a))
* **scout:** add a small-model search subagent and its skill ([db5b776](https://github.com/kovrichard/portable-agent-layer/commit/db5b7766f41d8bc637bb103bbc63b88742d376be))
* **statusline:** refresh PAL's Claude Code statusline every 20 seconds ([9c31d9e](https://github.com/kovrichard/portable-agent-layer/commit/9c31d9e74e1735fa50b50d21921f25197ce9bb42))
* **statusline:** show each dark-factory task that is building or waiting ([5b5847d](https://github.com/kovrichard/portable-agent-layer/commit/5b5847df5ceff93d6a60f8c5d7adc124f0debcf0))
* **subagent-doctor:** accept a shipped subagent given by path ([b5bc4f1](https://github.com/kovrichard/portable-agent-layer/commit/b5bc4f172f66bbc7c6095d63804f633f398809b0))

# [0.115.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.114.0...v0.115.0) (2026-11-04)


### Bug Fixes

* **events:** match a queued message to its own channel by its hash ([c5c2726](https://github.com/kovrichard/portable-agent-layer/commit/c5c272622cc09151681b6cef3a63bf377ff149cd))
* **events:** read the channel per message from PAL_CHANNEL_FILE ([a2c384e](https://github.com/kovrichard/portable-agent-layer/commit/a2c384e7f119b8ddbdbb87bb6da6281e2db2aa58))
* **hooks:** read only the transcript tail in the Stop hook ([5291264](https://github.com/kovrichard/portable-agent-layer/commit/5291264fc68f817f6076daf179e119441e2f7de7))
* print error in package test ([e37cc4d](https://github.com/kovrichard/portable-agent-layer/commit/e37cc4d25d951beb1cd061490a11a4acd2103843))
* repo mode on canary updates canary ([021e738](https://github.com/kovrichard/portable-agent-layer/commit/021e738aaf9cd86c9e1620b4e7d93cb819dbb30f))
* **run-mode:** general unattended rules, attach commits during the run ([e69863b](https://github.com/kovrichard/portable-agent-layer/commit/e69863bd7c0cd46b5fbbbfb8a7fa6d90ce7a9967))
* **stop:** attach commits before any stop block ([f2f0d37](https://github.com/kovrichard/portable-agent-layer/commit/f2f0d37b7c2dc75103e537dbf94a412f3e9af5a3))
* **stop:** check replies again after a stop held for another reason ([21abcb3](https://github.com/kovrichard/portable-agent-layer/commit/21abcb3e9ea13ce9d244d98719837a86416bb4ca))


### Features

* **run-mode:** timebox and unattended runs with hook enforcement ([e148c18](https://github.com/kovrichard/portable-agent-layer/commit/e148c182f565d4297e35b5b4791b4b2f7a10c6e4))
* **schedule:** prompts added at a time of day, per user or project ([b96a2c0](https://github.com/kovrichard/portable-agent-layer/commit/b96a2c0b7e539fde6ffdebef9397055a2eccee1f))
* **telemetry:** implement daily anonymous heartbeat for usage tracking ([576c79d](https://github.com/kovrichard/portable-agent-layer/commit/576c79d4366fc48e82cb29737b0258a2f970172c))
* **unattended:** record the estimated against the actual run time ([42eff53](https://github.com/kovrichard/portable-agent-layer/commit/42eff53766832e2ee9fd05f9ce9f4f102ca90108))
* **unattended:** store what a run did next to its estimate ([5a6bf3e](https://github.com/kovrichard/portable-agent-layer/commit/5a6bf3e4082482fdc1fbba787f89edd9b8b77eb3))

# [0.114.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.113.0...v0.114.0) (2026-10-31)


### Bug Fixes

* **ci:** keep knip from flagging stable-only release plugins on canary ([8bbe92f](https://github.com/kovrichard/portable-agent-layer/commit/8bbe92f6e033028bff9031439ab0797aff45d447))
* **coach:** count only inputs with a valid verdict as reviewed ([de67eb3](https://github.com/kovrichard/portable-agent-layer/commit/de67eb3116f4d31fa47e1c50b27915cc8047c89d))
* **coach:** lock approval end to end and match every added identifier ([a9549dd](https://github.com/kovrichard/portable-agent-layer/commit/a9549dd1e1e3daf9bc4868ee6161cdd94533ffdf))
* **control-room:** read open work from the progress tree, not the handoff ([d7f0e08](https://github.com/kovrichard/portable-agent-layer/commit/d7f0e087c89ec43dac9733765a76623e09041723))
* **dark-factory:** a coach run that stores nothing keeps the user's corrections ([6335fda](https://github.com/kovrichard/portable-agent-layer/commit/6335fda02ba8cfcd586927885b5f55401f10342e))
* **dark-factory:** a plain lowercase name from the diff no longer blocks a coach rule ([8c89544](https://github.com/kovrichard/portable-agent-layer/commit/8c89544d60b35358143358884edd5e3277d002cc))
* **dark-factory:** adopt an open PR and tell a rebase conflict from a failed command ([fdcd20a](https://github.com/kovrichard/portable-agent-layer/commit/fdcd20a285e84aef175f1a648cbcad171042d03d))
* **dark-factory:** deny file-writing git flags for read-only roles ([3d4d84d](https://github.com/kovrichard/portable-agent-layer/commit/3d4d84ddfa39ab8c2b7b9071fe45529e3359eae5))
* **dark-factory:** drop an unused import and mark unused resolver parameters ([23f0596](https://github.com/kovrichard/portable-agent-layer/commit/23f05966e5682c682929b1b9b2cef6b8acce14cc))
* **dark-factory:** encode the build trace in plain JavaScript ([26d20c6](https://github.com/kovrichard/portable-agent-layer/commit/26d20c6db156c4e833e8167aa09c01c3f82df1f3))
* **dark-factory:** fail loudly when gh is missing or signed out ([21144f6](https://github.com/kovrichard/portable-agent-layer/commit/21144f6f752e1aa831630915ae674135f6549dc3))
* **dark-factory:** find the required tools on PATH instead of running them ([fb193d7](https://github.com/kovrichard/portable-agent-layer/commit/fb193d7e94bd9fb0cbedf1e783a230d6d82c76b7))
* **dark-factory:** give the coach test one PATH key so Windows finds the fake claude shim ([52c89f2](https://github.com/kovrichard/portable-agent-layer/commit/52c89f26208e35d2ff4806ff45390390c67e9438))
* **dark-factory:** harden CI wait, rerun and red-test handling ([154f105](https://github.com/kovrichard/portable-agent-layer/commit/154f105026efc48f92d9be8fff08ee8419a1bed6))
* **dark-factory:** leave the factory home to its own default and migrate an install there ([2c21203](https://github.com/kovrichard/portable-agent-layer/commit/2c21203d0edeb1943af4c43e259100e0bcb32f5e))
* **dark-factory:** lock findings writes, skip checked tasks, document coach scope ([3d56707](https://github.com/kovrichard/portable-agent-layer/commit/3d56707f8b0f13042847d6f06c64651021499e35))
* **dark-factory:** pass quoted and multi-line arguments to Windows .cmd shims ([29e635a](https://github.com/kovrichard/portable-agent-layer/commit/29e635a8efa9628f22759e06368cabfbc441ce13))
* **dark-factory:** pass the build trace as quoted JSON instead of base64 ([26a942c](https://github.com/kovrichard/portable-agent-layer/commit/26a942c922d150062c6bd2015aec49f1cce6260b))
* **dark-factory:** quote the plugin root in the build's script commands ([ec9ed05](https://github.com/kovrichard/portable-agent-layer/commit/ec9ed056cdb0124e71345bd7d7c6a255b84ba82f))
* **dark-factory:** run every build step on the config prepare froze ([7bd9f70](https://github.com/kovrichard/portable-agent-layer/commit/7bd9f701d5fd7c96cc763b48c75a6d3c187f5469))
* **dark-factory:** skip the before roles on a rerun that already has commits ([fa2a5b2](https://github.com/kovrichard/portable-agent-layer/commit/fa2a5b22ab5c608b2fa6225d38038e1d719757eb))
* **gates:** gate a subagent's handback, where a late SubagentStop block is dropped ([1a8e42e](https://github.com/kovrichard/portable-agent-layer/commit/1a8e42eb28bd146f90bafbfe4d8314d05f398241))
* **install:** leave dark-factory off by default ([e19554b](https://github.com/kovrichard/portable-agent-layer/commit/e19554bdc973c49919a75b3ccdc640b8d8a32aea))
* **install:** remove the handoff-note allow rule from older installs ([c0231eb](https://github.com/kovrichard/portable-agent-layer/commit/c0231eb57b639d08e604a24f66334c87f5f05add))
* **install:** skip bun install under the test sandbox ([4c62ef9](https://github.com/kovrichard/portable-agent-layer/commit/4c62ef9a2b3675595df603ff98df9091761e33b0))
* **migrate:** repoint a migrated task's worktree and ignore blocked steps when pending ([d4aecfc](https://github.com/kovrichard/portable-agent-layer/commit/d4aecfc8cd5b82e0c5949ed6946a18bd8bf26fbe))
* **migrate:** report the old progress-tree events merged and cover v9 messages ([8fc1c12](https://github.com/kovrichard/portable-agent-layer/commit/8fc1c1232f1dbe4348a4b2912adc66069b3fd05e))
* **migrate:** retire the removed progress-tree gate keys ([88ab4f9](https://github.com/kovrichard/portable-agent-layer/commit/88ab4f983a307281ffc5582282b16fdec7c49d7b))
* **progress-tree:** attach a PR once per node when two tasks report it ([b0a59cc](https://github.com/kovrichard/portable-agent-layer/commit/b0a59cca326fe01dfdfb12aa7c6cddad0eecb884))
* **progress-tree:** attach only commits made in this checkout ([d67b114](https://github.com/kovrichard/portable-agent-layer/commit/d67b11402a6344ebb74b5283c846a918a0aa7200))
* **progress-tree:** list a PR or commit once, attach factory runs only when started ([7f06a23](https://github.com/kovrichard/portable-agent-layer/commit/7f06a23ef1d2da805f0ef18334df54e953eeac46))
* **progress-tree:** skip the decision gate on unprompted turns, list parked work once ([22e0ffc](https://github.com/kovrichard/portable-agent-layer/commit/22e0ffceea9724ab091a9c836499974631668af3))
* record user instruction import misses once per task ([9331749](https://github.com/kovrichard/portable-agent-layer/commit/9331749ed4fc280b3465cb2529ee253d799992bf))
* **rtk:** leave git to a worktree agent, where Claude Code refuses rtk git ([4fb7f39](https://github.com/kovrichard/portable-agent-layer/commit/4fb7f390e5784a34d5c700a42513773132793fe5))
* **security:** stop blocking managed paths named in prose, let pal cli through ([3a37504](https://github.com/kovrichard/portable-agent-layer/commit/3a375045618352717cfa4a12476d47f3ad3cd813))
* **test:** a caught subprocess refusal fails the test that spawned, not the next one ([72b7b73](https://github.com/kovrichard/portable-agent-layer/commit/72b7b73db1a1803cac1cb69d42a832f1e7436809))
* **tests:** pass the setup envs to spawned processes ([539e249](https://github.com/kovrichard/portable-agent-layer/commit/539e2498185de704fbb392e7df42dd6b13c42380))


### Features

* **dark-factory:** add the coach role's policy, result schema and prompt ([2b8d342](https://github.com/kovrichard/portable-agent-layer/commit/2b8d3428eea6fee140b46135c2626ff0ad9fd74d))
* **dark-factory:** add the dark-factory software factory plugin ([da20a6d](https://github.com/kovrichard/portable-agent-layer/commit/da20a6db786237079ce996b06149807a36a7ebed))
* **dark-factory:** coach gives a verdict on every transcript and correction ([deffdb6](https://github.com/kovrichard/portable-agent-layer/commit/deffdb6af3b8d6342978c74fff8a620d2845e875))
* **dark-factory:** compute run metrics from the event log ([45dc503](https://github.com/kovrichard/portable-agent-layer/commit/45dc503af4847f3f9a712b14109b734ee35da4a5))
* **dark-factory:** keep the factory's state in the PAL home ([3c4b07a](https://github.com/kovrichard/portable-agent-layer/commit/3c4b07a17c3a32de5fc151acafbb3cd8afbdadfb))
* **dark-factory:** read the user's commits on a merged PR as corrections ([b4a6d0c](https://github.com/kovrichard/portable-agent-layer/commit/b4a6d0c3c07401359cfbf9e67e1959fd132b5e69))
* **dark-factory:** record transcript paths and the head of each push ([feea5a4](https://github.com/kovrichard/portable-agent-layer/commit/feea5a489dbe03f57c9091593e7343f9b44dd485))
* **dark-factory:** repro.md picks one fix, and the reviewer flags reinvented code ([ef8d8d1](https://github.com/kovrichard/portable-agent-layer/commit/ef8d8d1afd286f8078c9dee6fbf48cb9a62fbf58))
* **dark-factory:** roles get the user's and the repo's CLAUDE.md as instructions ([fd33943](https://github.com/kovrichard/portable-agent-layer/commit/fd339430fa410644df8cb65c2da9a8f8122b5c26))
* **dark-factory:** run one factory role headless with claude -p ([e62d291](https://github.com/kovrichard/portable-agent-layer/commit/e62d2915d7eb5de2f3be36b58cacc1a8472d8391))
* **dark-factory:** run the build headless with scripts/build.mjs ([804c3ce](https://github.com/kovrichard/portable-agent-layer/commit/804c3ce3c32f8843ebddb44a382cd90e5cbaba18))
* **dark-factory:** run the coach after every ready or stuck run ([399ac56](https://github.com/kovrichard/portable-agent-layer/commit/399ac56295024613ba91abaf7ea60ba098cad7b5))
* **dark-factory:** store coach findings and reject rules that name the run's code ([580d3a1](https://github.com/kovrichard/portable-agent-layer/commit/580d3a1e27c26614699175aada6baad2039b9849))
* **dark-factory:** write a task's events to its folder so a run can be quoted ([8b34ac4](https://github.com/kovrichard/portable-agent-layer/commit/8b34ac46eb8cd1a7b15b67c017f26400c50122d0))
* **gates:** refuse to launch an editing subagent outside a worktree ([59e59ff](https://github.com/kovrichard/portable-agent-layer/commit/59e59ff02d2e6fa53c566980c4da00fb42f28581))
* **gates:** run the repo gates when a subagent in its own worktree stops ([898bfad](https://github.com/kovrichard/portable-agent-layer/commit/898bfad389538e535a0621c302b9dfadada8fd6e))
* **install:** enable dark-factory when PAL installs into Claude Code ([bce4f3a](https://github.com/kovrichard/portable-agent-layer/commit/bce4f3ad8ee2659a5bad477ac09b403bedf81a79))
* **learning:** remove the dead learning stores ([ff5e3a0](https://github.com/kovrichard/portable-agent-layer/commit/ff5e3a081c4de8289c51b22995671b6d59766cb3))
* **learning:** stop injecting failure lessons and prior-lesson retrieval ([f83b8f6](https://github.com/kovrichard/portable-agent-layer/commit/f83b8f63711e8c359f56b5330d30e6adb92afbcf))
* **progress-tree:** attach PRs and factory runs from agent hooks ([881736f](https://github.com/kovrichard/portable-agent-layer/commit/881736f933be45139156132f8aa0d493d8542349))
* **progress-tree:** attach published artifacts and stop sending turns back ([de08817](https://github.com/kovrichard/portable-agent-layer/commit/de08817d0d36320de0a782c04f642847a12cac31))
* **progress-tree:** record merged or closed PRs on their node at session start ([7a817c3](https://github.com/kovrichard/portable-agent-layer/commit/7a817c3eeb8a44f7f313c25206fe1f0abddebfca))
* **progress-tree:** rename the work tree to the progress tree ([2e51f60](https://github.com/kovrichard/portable-agent-layer/commit/2e51f6070ef05aa3309935a87f041b6548cecc29))
* **progress-tree:** replace the handoff with the progress tree ([1ba61bc](https://github.com/kovrichard/portable-agent-layer/commit/1ba61bc1c7f8d850e5a13f18c9bce70c77473ad7))
* **progress-tree:** settle every PR, flag merged nodes, park idle ones, refuse repeat topics ([fb05113](https://github.com/kovrichard/portable-agent-layer/commit/fb051131f90a6bedb277b57edb3b786a1e55d553))
* **progress-tree:** store the progress tree under progress-tree names ([b261e53](https://github.com/kovrichard/portable-agent-layer/commit/b261e533f082078f25d1b2cb74fe33afc7955171))
* **progress:** retire threads, parking open ones in the progress tree ([e1b19c9](https://github.com/kovrichard/portable-agent-layer/commit/e1b19c967bc90ccf2b637d3feff490a1a21ed4ad))
* **test:** bun run test --fast / --spawn ([027bc39](https://github.com/kovrichard/portable-agent-layer/commit/027bc390defc9283a362b6c2f62b2bd89633cd6f))
* **update:** keep an install on the canary channel once it switches ([d11d20f](https://github.com/kovrichard/portable-agent-layer/commit/d11d20fdee2a11bc94a4fefe0dba8887bf670b21))
* **work-tree:** a session at the root that records on a parked node wakes it ([974e4ba](https://github.com/kovrichard/portable-agent-layer/commit/974e4ba5b8388802672e23061a214bd91440f4e9))
* **work-tree:** decision gate backed by a Haiku 5.5 decision labeller ([1499548](https://github.com/kovrichard/portable-agent-layer/commit/1499548f4e1f128a2c906c996755d6d8fa4bb52a))
* **work-tree:** one active node per session ([d429de2](https://github.com/kovrichard/portable-agent-layer/commit/d429de27308102056f35ae160e4e2b16a1818f10))
* **work-tree:** the project is the root of its tree; sessions start there ([591a587](https://github.com/kovrichard/portable-agent-layer/commit/591a5876bc8cb868c1ae830e6c6d546abb021c03))


### Performance Improvements

* **hooks:** read only the current turn in the blocking stop checks ([64e31e3](https://github.com/kovrichard/portable-agent-layer/commit/64e31e3e185e9ca0b1c9137dddc572ba922523df))

# [0.113.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.112.0...v0.113.0) (2026-10-19)


### Features

* **update:** canary prerelease channel with pal cli update --canary ([9dc5426](https://github.com/kovrichard/portable-agent-layer/commit/9dc5426e3766c5406beaf23f4170f839814576b4))

# [0.112.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.111.0...v0.112.0) (2026-10-19)


### Features

* **work-tree:** an append-only work tree and pal cli work ([3a5e240](https://github.com/kovrichard/portable-agent-layer/commit/3a5e240c75c665bce76d45cb9923a03bb1834692))
* **work-tree:** attach git progress at turn end and send back unrecorded work ([3a7e74c](https://github.com/kovrichard/portable-agent-layer/commit/3a7e74c8bf381d3e0a1fcdb9ed38286662c31c79))
* **work-tree:** carry the tree into every session and every prompt ([93e96df](https://github.com/kovrichard/portable-agent-layer/commit/93e96dfc9ef0397b89e50daed65518536d5f5220))
* **work-tree:** make the work tree and its gate opt-in until 1.0 ([607795f](https://github.com/kovrichard/portable-agent-layer/commit/607795f8e4b6f728039f7aae11797ea91a988bdc))
* **work-tree:** ship the work-tree rule only to installs that opted in ([b29a2e3](https://github.com/kovrichard/portable-agent-layer/commit/b29a2e3698a311bef4a2c14cb2c9a9c6d991e200))
* **work-tree:** tell agents to keep the work tree true ([6417ca4](https://github.com/kovrichard/portable-agent-layer/commit/6417ca42a05cf96990a1859894656847cbd45beb))

# [0.111.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.110.0...v0.111.0) (2026-10-19)


### Features

* **research-entity:** read the Hungarian company register directly ([1aaa2cc](https://github.com/kovrichard/portable-agent-layer/commit/1aaa2cc43c380a49ed09fd2832428a7ffead6977))
* **research-entity:** route company lookups through a table of country registers ([4a62fca](https://github.com/kovrichard/portable-agent-layer/commit/4a62fcaba66bc17ed7e5f18ddb6898c56b59310b))

# [0.110.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.109.0...v0.110.0) (2026-10-19)


### Bug Fixes

* **models:** bill GPT-6 and GPT-5.6 cache writes at OpenAI's premium ([39dbc24](https://github.com/kovrichard/portable-agent-layer/commit/39dbc2486203e188f5046cbc9efe63355cda9ce4))


### Features

* **infer:** add a flagship tier ([41a9683](https://github.com/kovrichard/portable-agent-layer/commit/41a9683831a37feae26f0ac7c902edeed6280170))
* **infer:** add a large tier, with reasoning effort where models run out ([e9a531a](https://github.com/kovrichard/portable-agent-layer/commit/e9a531a531cadbde29a5f8297ab5f830fe1a698f))
* **models:** run medium on Sonnet 5.5 and the flagship on Fable 5.1 ([8ff6204](https://github.com/kovrichard/portable-agent-layer/commit/8ff6204fc300e0447c82f40a9561728faa89985e))
* **scientific-research:** drop preprints and MDPI, prefer Q1, name every funder ([811a877](https://github.com/kovrichard/portable-agent-layer/commit/811a877dbd61c80cd09259fc1c9ddd4480aae4a7))

# [0.109.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.108.0...v0.109.0) (2026-10-14)


### Bug Fixes

* **adaptation:** correction-kind prompt reads the issue as a hint ([2295882](https://github.com/kovrichard/portable-agent-layer/commit/229588278d2c16d9a879d1ef6b9f0b3c7c6deec3))
* **update:** never offer an older npm latest as an update ([2c5a34c](https://github.com/kovrichard/portable-agent-layer/commit/2c5a34c6fc4d98100c560f4025169aa8f3539730))


### Features

* **adaptation:** a correction-kind labeller on Haiku 5.5 ([3387bf0](https://github.com/kovrichard/portable-agent-layer/commit/3387bf018a4a45c100894a75d95c2bd50003e81b))
* **adaptation:** a kind on every draft, and a failed trigger is offered as an opinion ([f8497fe](https://github.com/kovrichard/portable-agent-layer/commit/f8497feb7bc2da33c90ae65227ab25eaacfdaf82))
* **adaptation:** an opinion needs five corrections of its kind, and a duplicate gets advice ([72cbf4c](https://github.com/kovrichard/portable-agent-layer/commit/72cbf4c6e8a0f980084956b35caec0bf4e89813f))
* **adaptation:** an opinion's effect needs 5 corrections before and beats the other kinds ([20266f8](https://github.com/kovrichard/portable-agent-layer/commit/20266f88d078ad79980825db6cf328440b494688))
* **adaptation:** every draft is an opinion, and a rule only when its optional trigger proves ([a8e4395](https://github.com/kovrichard/portable-agent-layer/commit/a8e439571dd9ccbbcc9c100de509990acf70e1ea))
* **adaptation:** one labelling per rate, one opinion per kind ([064e025](https://github.com/kovrichard/portable-agent-layer/commit/064e0257a8fa1eb8dc89f8ec9d478e5d18bafad0))
* **adaptation:** opinions as approved rules without a trigger ([a3c9baf](https://github.com/kovrichard/portable-agent-layer/commit/a3c9baf1d4ed49031347c786533892ab4d94c47b))
* **adaptation:** store each confirmed correction's kind on its turn ([b5084f3](https://github.com/kovrichard/portable-agent-layer/commit/b5084f3dbf7a7c7898e03f4069c935d163ed6ebd))
* **cli:** pal cli correction reports each kind per 100 turns and backfills kinds ([d22279a](https://github.com/kovrichard/portable-agent-layer/commit/d22279a864864cf76b1e40e508a3f6626171bcde))
* **control-room:** offer each draft the decisions its proof allows, and retire from the page ([f8c1e00](https://github.com/kovrichard/portable-agent-layer/commit/f8c1e00a88f35122bb04664e0acdb1b052fee0d9))

# [0.108.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.107.0...v0.108.0) (2026-10-14)


### Bug Fixes

* **mutation:** copy eval/ into the Stryker sandbox ([53fc19b](https://github.com/kovrichard/portable-agent-layer/commit/53fc19b899cd643aa1950f0465799a445abf84db))


### Features

* **cli:** pal cli infer --route prints the planned agent, route and model ([36e47f8](https://github.com/kovrichard/portable-agent-layer/commit/36e47f8104e69d80450b701aac665bee6a26e431))

# [0.107.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.106.0...v0.107.0) (2026-10-14)


### Features

* **skills:** scientific-research answers from cited, verified sources ([d030952](https://github.com/kovrichard/portable-agent-layer/commit/d030952ee7f1fe2335e34d15f74b457c763897f3))

# [0.106.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.105.0...v0.106.0) (2026-10-13)


### Features

* **models:** price the current openai line and kimi k3 on fireworks ([56c7d4c](https://github.com/kovrichard/portable-agent-layer/commit/56c7d4cd92a1aedaa38a6f5222857b3215352091))

# [0.105.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.104.2...v0.105.0) (2026-10-13)


### Bug Fixes

* **antigravity:** back up settings.json only when it changes ([05b4df1](https://github.com/kovrichard/portable-agent-layer/commit/05b4df1cb4e660b490da12d54ab0cce79a0473df))
* **claude:** back up settings.json only when install or uninstall changes it ([f707230](https://github.com/kovrichard/portable-agent-layer/commit/f707230ca0c982097607ee5aaa504ba2219ac2a5))
* **codex:** back up hooks and allowlist rules only when they change ([0b56002](https://github.com/kovrichard/portable-agent-layer/commit/0b5600239bc083b4f9d84574a7146c88e0322ae4))
* **cursor:** back up hooks and cli-config only when they change ([f9116a8](https://github.com/kovrichard/portable-agent-layer/commit/f9116a8571cccd2f3570e9bfd5e9d93da9ca7fea))


### Features

* **targets:** write a config only when it changes, keeping five backups ([a7c258c](https://github.com/kovrichard/portable-agent-layer/commit/a7c258c80a786a74b8682d1abb075e6c265e3100))

## [0.104.2](https://github.com/kovrichard/portable-agent-layer/compare/v0.104.1...v0.104.2) (2026-10-13)


### Bug Fixes

* **usage:** label pal inference sections with the model version ([16068f8](https://github.com/kovrichard/portable-agent-layer/commit/16068f856de5ab6a15c5b2bafe79266f82679571))

## [0.104.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.104.0...v0.104.1) (2026-10-13)


### Bug Fixes

* **usage:** read claude code transcripts it deleted from pal's archive ([6a13bdd](https://github.com/kovrichard/portable-agent-layer/commit/6a13bdd1f72bf1009440c0bc9fe70882d73752fa))

# [0.104.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.103.1...v0.104.0) (2026-10-13)


### Bug Fixes

* **cost:** stop counting copilot cache writes as uncached input ([0a54b80](https://github.com/kovrichard/portable-agent-layer/commit/0a54b80696203f1ea681946e66170da149e12c0c))


### Features

* **inference:** read copilot's output tokens from its session file ([37b614e](https://github.com/kovrichard/portable-agent-layer/commit/37b614ebcdf6ebd6a8f6b7e58019e1f8cdb8ba51))

## [0.103.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.103.0...v0.103.1) (2026-10-13)


### Bug Fixes

* **inference:** keep pal's instructions out of copilot spawns ([58307c2](https://github.com/kovrichard/portable-agent-layer/commit/58307c2e0877f1ee7d4c047f36aa3dd5c7eda238))

# [0.103.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.102.0...v0.103.0) (2026-10-13)


### Features

* **cost:** cost per commit and per closed isc, and cache hit rate ([8fc45bc](https://github.com/kovrichard/portable-agent-layer/commit/8fc45bc68980c9be04c2542cdfa36b22bbafe57c))
* **cost:** model mix and pal's own spend per caller ([de3f717](https://github.com/kovrichard/portable-agent-layer/commit/de3f71750007b43594f9fcbc7fb6efeb9274c97e))
* **cost:** most expensive projects, sessions, days and turns ([7bc741d](https://github.com/kovrichard/portable-agent-layer/commit/7bc741d830c5188fa879f70ee54e11c74c294048))
* **cost:** pal's context overhead per session ([04789e1](https://github.com/kovrichard/portable-agent-layer/commit/04789e13e5d6035e45553ad49032a3f648dba6ff))
* **hooks:** log how much context pal injects per session ([f61cd8b](https://github.com/kovrichard/portable-agent-layer/commit/f61cd8bdb800ef2da9fa6d8dbfd9cada4c9bdbef))

# [0.102.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.101.0...v0.102.0) (2026-10-13)


### Features

* **patterns:** focus blocks ([2f629eb](https://github.com/kovrichard/portable-agent-layer/commit/2f629ebbd5d1b1fb58678cfc4c7972b527d43bd3))
* **patterns:** one-project days and context switches ([cb446a9](https://github.com/kovrichard/portable-agent-layer/commit/cb446a942388886e7928523134a29804f423b5b8))
* **patterns:** pal cli patterns prints the current sprint and quiet projects ([7b2ff05](https://github.com/kovrichard/portable-agent-layer/commit/7b2ff05dae9b9044e47b3cad0db07c4801c57a17))
* **patterns:** per-project profile and agent and channel mix ([8019aaa](https://github.com/kovrichard/portable-agent-layer/commit/8019aaa6404984575dae40b51f0bdc5321139295))
* **wrapped:** most active weekday and month ([02f8131](https://github.com/kovrichard/portable-agent-layer/commit/02f8131b09191c30bcf7d4dba4d4770840609fe9))

# [0.101.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.100.0...v0.101.0) (2026-10-13)


### Features

* **wrapped:** agents ([77f8b8f](https://github.com/kovrichard/portable-agent-layer/commit/77f8b8f362f001615d71154925a8cc5b0726239f))
* **wrapped:** habits ([93f7c42](https://github.com/kovrichard/portable-agent-layer/commit/93f7c42c53bb34d0d83795f949aea68996d2780f))
* **wrapped:** pal cli wrapped prints the year's totals ([52db636](https://github.com/kovrichard/portable-agent-layer/commit/52db6367c9eed79ab32ce2c2c00661bdada07e92))
* **wrapped:** records ([43d4197](https://github.com/kovrichard/portable-agent-layer/commit/43d419730762c2421846c45447c9f99768e9378c))
* **wrapped:** skills, rules and promises ([4fde90c](https://github.com/kovrichard/portable-agent-layer/commit/4fde90c15b6bf417b4e3fc838f0782ec2b17ea25))

# [0.100.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.99.2...v0.100.0) (2026-10-13)


### Bug Fixes

* **hooks:** count klint gate runs as hook runs in both configs ([b8cf7e7](https://github.com/kovrichard/portable-agent-layer/commit/b8cf7e7ae883183b8e92ef6a8149973a18c4ad28))
* **token-usage:** log the model inference ran on, not Haiku ([7a0e9ac](https://github.com/kovrichard/portable-agent-layer/commit/7a0e9acaa6d94756da6b8916ea5489f1d8aa7070))


### Features

* **inference:** log inference usage in model_call's token fields ([b930ee6](https://github.com/kovrichard/portable-agent-layer/commit/b930ee6fce3542bbb0a7f3b4550a1e0238b76e66))
* **inference:** read antigravity spawns' tokens from its result event ([7287eb3](https://github.com/kovrichard/portable-agent-layer/commit/7287eb3f7cb743d5eafc71523fe6acb171a79768))
* **inference:** read claude spawns' tokens from its JSON result ([dc85ac7](https://github.com/kovrichard/portable-agent-layer/commit/dc85ac7ac8a661f630f12805e75be9fc82285bd0))
* **inference:** read codex spawns' tokens from its JSON events ([1c44683](https://github.com/kovrichard/portable-agent-layer/commit/1c44683090808622e0276a80daea876c8d17686a))
* **inference:** read copilot spawns' prompt tokens from its JSON events ([db05d49](https://github.com/kovrichard/portable-agent-layer/commit/db05d4957f6f97066a88a9472bbeb746abf604de))
* **inference:** read opencode spawns' tokens from its step events ([0797982](https://github.com/kovrichard/portable-agent-layer/commit/079798217a08fc71c6cbbdea2201a18cc8cbe2ed))

## [0.99.2](https://github.com/kovrichard/portable-agent-layer/compare/v0.99.1...v0.99.2) (2026-10-13)


### Performance Improvements

* **deep-research:** search with gemini-3.8-flash ([63d7782](https://github.com/kovrichard/portable-agent-layer/commit/63d77828c41edac8b5b0451a9544ba844a3dae4d))

## [0.99.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.99.0...v0.99.1) (2026-10-13)


### Performance Improvements

* **analyze-youtube:** analyze videos with gemini-3.8-flash ([e024603](https://github.com/kovrichard/portable-agent-layer/commit/e024603e73d7dfe65426af9dc186032265e251a0))

# [0.99.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.98.0...v0.99.0) (2026-10-13)


### Features

* **events:** backfill knowledge entities as entity_first_seen events ([b00bfad](https://github.com/kovrichard/portable-agent-layer/commit/b00bfad80773df0d53f2372f115f5f54b5486829))
* **events:** backfill project registrations, ISC closes and decisions ([5a5e298](https://github.com/kovrichard/portable-agent-layer/commit/5a5e2988e5d48bcf6a34de1b968cc3a0bddec272))
* **events:** backfill the Discord bot's promises as promise events ([85ad67d](https://github.com/kovrichard/portable-agent-layer/commit/85ad67db09101bb01678c577e348b63c8d97bfda))
* **events:** collect a deleted Claude transcript from PAL's copy ([a86d2c3](https://github.com/kovrichard/portable-agent-layer/commit/a86d2c348eb6c0db68a59e535f3318cc3faee0fd))
* **events:** log ISA history as commitments and stream it live ([0cacb3d](https://github.com/kovrichard/portable-agent-layer/commit/0cacb3dcb83a7a418523473e8d3da1518c219c88))

# [0.98.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.97.0...v0.98.0) (2026-10-12)


### Bug Fixes

* **cli:** load the event backfill only when it runs ([a13f007](https://github.com/kovrichard/portable-agent-layer/commit/a13f00745ab7b3739b3787a8026123bbf3716568))
* **events:** leave the test suite's leaked ledger rows out of the backfill ([167d687](https://github.com/kovrichard/portable-agent-layer/commit/167d6875acc7a227de1a9845153d65bba7241fc8))
* **events:** type a Claude model call's timestamp instead of defaulting it ([18571c0](https://github.com/kovrichard/portable-agent-layer/commit/18571c09514dfc5225efcab103e93eb6e6a58403))
* **usage:** price Opus 5.5, Sonnet 5.5 and Fable 5.1 at their own rates ([d4b25cd](https://github.com/kovrichard/portable-agent-layer/commit/d4b25cd2cfd68ac3e2cdb3363e6a9d9bc641ff0a))


### Features

* **events:** backfill git history as commit events ([9f2b64c](https://github.com/kovrichard/portable-agent-layer/commit/9f2b64c7496e6a93159bbc2e161b48bc8bdcac35))
* **events:** backfill legacy turn files as turn events ([f643ebe](https://github.com/kovrichard/portable-agent-layer/commit/f643ebe753adc16f3289751fe5a1b1cde6e08e8c))
* **events:** backfill ratings as rating events ([7103c79](https://github.com/kovrichard/portable-agent-layer/commit/7103c793b2c03bc926012d21ff9b6c028cc9d206))
* **events:** backfill recorded sessions as session_end events ([d42381c](https://github.com/kovrichard/portable-agent-layer/commit/d42381cd92e372f9c571be74c8e777c7bfd035f7))
* **events:** backfill the action ledger as action events ([bd1fd0d](https://github.com/kovrichard/portable-agent-layer/commit/bd1fd0d0b2eae14821b1caeba5945aaf896924a9))
* **events:** record each agent's billing mode on its model calls ([2e132bc](https://github.com/kovrichard/portable-agent-layer/commit/2e132bc86685df0e22108bfb0a9cf2443ce64a6b))
* **events:** stream ledger entries live as action events ([bbfe393](https://github.com/kovrichard/portable-agent-layer/commit/bbfe393a6441fbb3143c1d97223e030fc80d4ebe))
* **events:** stream ratings live as rating events ([56e7ad0](https://github.com/kovrichard/portable-agent-layer/commit/56e7ad07dda431f11d1d522f14400e49902e8e27))
* **usage:** date what each subscription plan costs per month ([551e6ec](https://github.com/kovrichard/portable-agent-layer/commit/551e6ec7d3b73e1dee0d764d761172c320f16b2a))
* **usage:** pal cli cost, each month paid against its API-equivalent ([1d0dffd](https://github.com/kovrichard/portable-agent-layer/commit/1d0dffdcc6e2d7d580fce2443afeefafb04cebe5))
* **usage:** price every call at the rate in force on its date ([2371518](https://github.com/kovrichard/portable-agent-layer/commit/237151893270756e85dfcc0985efecacd811d09b))

# [0.97.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.96.1...v0.97.0) (2026-10-12)


### Features

* **events:** log opencode tool calls that fail ([25d69a5](https://github.com/kovrichard/portable-agent-layer/commit/25d69a54878b1a3e397c5783100e723cebe37bdd))
* **events:** time Antigravity's prompt hook ([8919050](https://github.com/kovrichard/portable-agent-layer/commit/89190502aee59439592c48d815a8bdd42c876e6c))

## [0.96.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.96.0...v0.96.1) (2026-10-12)


### Bug Fixes

* **control-room:** build the page once, and only when it is out of date ([6262e50](https://github.com/kovrichard/portable-agent-layer/commit/6262e50a92226348a695ee1c31cdcd0f103505da))

# [0.96.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.95.1...v0.96.0) (2026-10-12)


### Features

* **events:** collect Antigravity's conversations ([a4ebd8d](https://github.com/kovrichard/portable-agent-layer/commit/a4ebd8dafb84984bc5a5fbcbb49b2ea06731ec2d))
* **events:** collect at session stop, at most every quarter hour ([577d103](https://github.com/kovrichard/portable-agent-layer/commit/577d1039e68197f4a2d44e67d4958c51a0dbee65))
* **events:** collect Claude Code's model calls into the event log ([0ce1e88](https://github.com/kovrichard/portable-agent-layer/commit/0ce1e88a603eaa146c5497681eb035b42c02b276))
* **events:** collect Codex's model calls ([702e0b2](https://github.com/kovrichard/portable-agent-layer/commit/702e0b29a7debcd105eb32870228fe455d8d9a3f))
* **events:** collect Copilot's model calls from its session store ([20ed5bd](https://github.com/kovrichard/portable-agent-layer/commit/20ed5bd68c4fbda8ec146996442bf69757d29f43))
* **events:** collect opencode's model calls through a credential-proof reader ([6082aa5](https://github.com/kovrichard/portable-agent-layer/commit/6082aa5ee4ae581e868075ef38f2ec308da2c0e5))

## [0.95.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.95.0...v0.95.1) (2026-10-12)


### Bug Fixes

* **usage:** bill a message at its last line, not a streaming partial ([c667e26](https://github.com/kovrichard/portable-agent-layer/commit/c667e26ca8e17c2181611608ed362c7f074eaef6))
* **usage:** bill each Claude Code message once, not once per content block ([f1856c2](https://github.com/kovrichard/portable-agent-layer/commit/f1856c2128b4c07a89932084243063147d7484af))

# [0.95.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.94.0...v0.95.0) (2026-10-12)


### Bug Fixes

* **events:** logging never fails the hook it runs in ([786918d](https://github.com/kovrichard/portable-agent-layer/commit/786918d186d0081549bf236ab6e6eec89b2d83d2))


### Features

* **content:** keep a gzipped copy of every Claude Code transcript ([b5abb1a](https://github.com/kovrichard/portable-agent-layer/commit/b5abb1aefbacdf25b1e5dcebbcf77a906af897b5))
* **events:** a commitment event when an ISC is kept, dropped, snoozed or reopened ([744490d](https://github.com/kovrichard/portable-agent-layer/commit/744490d0de47ae3d3556c6342fdc0260faf948a5))
* **events:** a tool_call event for every tool call on every agent ([0c6e327](https://github.com/kovrichard/portable-agent-layer/commit/0c6e32792807a1815142a116397f36613e385e15))
* **events:** entity_first_seen when a new entity enters the knowledge store ([759e928](https://github.com/kovrichard/portable-agent-layer/commit/759e928f3561ce342ff684865333c7e755de4a11))
* **events:** hook_timing for the stop and prompt hooks ([0a01741](https://github.com/kovrichard/portable-agent-layer/commit/0a01741e69eb68617bbfe890b79af395244f83b2))
* **events:** inference_call for every inference PAL makes ([4ca83a9](https://github.com/kovrichard/portable-agent-layer/commit/4ca83a9b7a15e62e4f9b1713855b77724576f82a))
* **events:** local append-only event stream with content store ([748a540](https://github.com/kovrichard/portable-agent-layer/commit/748a540888c54b9b7e532e9d1c1de5243d5fdef0))
* **events:** log compaction on Cursor, Copilot and Codex ([e09043f](https://github.com/kovrichard/portable-agent-layer/commit/e09043f68dbd9a0b07965302995afe59be225a3a))
* **events:** log opencode session starts, compactions and denied calls ([a0294b9](https://github.com/kovrichard/portable-agent-layer/commit/a0294b991e7dd680898f057fa07967eea440140a))
* **events:** pal cli events discord-nag for the bot's nags and answer times ([ecb3cfe](https://github.com/kovrichard/portable-agent-layer/commit/ecb3cfe37d9c3c3b13a1b92c4550d2f95077e401))
* **events:** pal_update for every self-update attempt and skip ([c1d83e1](https://github.com/kovrichard/portable-agent-layer/commit/c1d83e152375b7374cf8efa83fb69d686baa9580))
* **events:** permission prompts, notifications and how long the user took ([b5a66c6](https://github.com/kovrichard/portable-agent-layer/commit/b5a66c6f5516da7c8f4986eacdea341019afee57))
* **events:** session model, branch and size, and the program a shell call ran ([30c5978](https://github.com/kovrichard/portable-agent-layer/commit/30c59781a079bc02f6ec1c33d895fe6502be64fd))
* **events:** session start, end and compaction events ([0965879](https://github.com/kovrichard/portable-agent-layer/commit/0965879f6f7206b1fe057135678f58365bc43832))
* **interaction:** log turns as events in the stream ([897d172](https://github.com/kovrichard/portable-agent-layer/commit/897d172442a3c6edd1c24ea86cd867467bb01bce))
* **interaction:** turn extras and reply events ([97cbf8b](https://github.com/kovrichard/portable-agent-layer/commit/97cbf8b74194afcc63f0171c0e8c8cdb08a01506))
* **work-tracking:** archive sessions pruned from sessions.json ([3d1f22d](https://github.com/kovrichard/portable-agent-layer/commit/3d1f22d92a25539fdff829d2049bd047854d45ad))


### Performance Improvements

* **events:** log tool calls without a blocking process ([a96f2e4](https://github.com/kovrichard/portable-agent-layer/commit/a96f2e43b8a7c88575f3f5494869c0d0b6ddacf2))

# [0.94.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.93.0...v0.94.0) (2026-10-10)


### Features

* **cli:** pal cli infer --web lets the model search the web ([217c62e](https://github.com/kovrichard/portable-agent-layer/commit/217c62eede5c4f022c314f0a945ac6498132f45d))
* **inference:** let a call search the web and do nothing else ([481f263](https://github.com/kovrichard/portable-agent-layer/commit/481f263cd9004cdcd2189266d44ef6d8c37a40ca))
* **knowledge:** look up new companies and contacts on Wikipedia for review ([213de19](https://github.com/kovrichard/portable-agent-layer/commit/213de190a034a46e7b57231a81b4637d7eb5379e))
* **knowledge:** research new companies and contacts on the web for review ([74f0de4](https://github.com/kovrichard/portable-agent-layer/commit/74f0de47c2c76853789cb6b9ceb5e43d001b63a4))
* **skills:** research-entity runs pal cli knowledge research ([22e8f30](https://github.com/kovrichard/portable-agent-layer/commit/22e8f306e456d78785c0d09db9c05f60b0efe215))

# [0.93.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.92.0...v0.93.0) (2026-10-10)


### Bug Fixes

* **inference:** run Copilot without tools so a background call can't act ([415ac9d](https://github.com/kovrichard/portable-agent-layer/commit/415ac9dfbf3be9596e077fe0485167b87f9faf68))


### Features

* **knowledge:** learn people and companies from chat, with a review queue ([c3ce095](https://github.com/kovrichard/portable-agent-layer/commit/c3ce0955b6d19799bbfff93b5dc5730e307ab12f))


### Performance Improvements

* **knowledge:** keep entity code out of module load for mutation testing ([dccbf0b](https://github.com/kovrichard/portable-agent-layer/commit/dccbf0bb3d7a8061e231a11fd6c238d7bdc1c575))

# [0.92.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.91.8...v0.92.0) (2026-10-10)


### Features

* **cli:** refuse an infer schema that cannot be checked ([f90b43d](https://github.com/kovrichard/portable-agent-layer/commit/f90b43d41f7ca7b453950c851acd8b4ceadaa253))
* **cli:** run one inference call with pal cli infer ([7cdddf0](https://github.com/kovrichard/portable-agent-layer/commit/7cdddf090e6903f484dfb3678c8ceee9c65708f3))
* **inference:** fail a reply that does not match its JSON schema ([3b016b1](https://github.com/kovrichard/portable-agent-layer/commit/3b016b19ad5aa7c49b5f38a84e86d2965d8d6a0e))

## [0.91.8](https://github.com/kovrichard/portable-agent-layer/compare/v0.91.7...v0.91.8) (2026-10-09)


### Bug Fixes

* **test:** delete and link test folders through Windows-safe helpers ([3290a90](https://github.com/kovrichard/portable-agent-layer/commit/3290a90de0b96694aec04d26f80a9fa90db306f2)), closes [#70](https://github.com/kovrichard/portable-agent-layer/issues/70) [#72](https://github.com/kovrichard/portable-agent-layer/issues/72)

## [0.91.7](https://github.com/kovrichard/portable-agent-layer/compare/v0.91.6...v0.91.7) (2026-10-09)


### Bug Fixes

* **hooks:** clear git's repository env vars before pre-push runs the tests ([2788563](https://github.com/kovrichard/portable-agent-layer/commit/2788563df1e8352fda932789ef63d00c4ed5e019))

## [0.91.6](https://github.com/kovrichard/portable-agent-layer/compare/v0.91.5...v0.91.6) (2026-10-09)


### Bug Fixes

* **usage:** report every agent's token usage in the new cli design ([f36c023](https://github.com/kovrichard/portable-agent-layer/commit/f36c0230e034fb4bbcfbd7533feac5b59304db28))

## [0.91.5](https://github.com/kovrichard/portable-agent-layer/compare/v0.91.4...v0.91.5) (2026-10-09)


### Bug Fixes

* **test:** clear git's repository env vars in the test preload ([7d64914](https://github.com/kovrichard/portable-agent-layer/commit/7d6491406922a7526e918dabc2beffd87be1d41a))

## [0.91.4](https://github.com/kovrichard/portable-agent-layer/compare/v0.91.3...v0.91.4) (2026-10-08)


### Bug Fixes

* **uninstall:** remove only the uninstalled agent's skill links ([01d5dec](https://github.com/kovrichard/portable-agent-layer/commit/01d5deccd441715a1fd4fc359467688beb4255f1))

## [0.91.3](https://github.com/kovrichard/portable-agent-layer/compare/v0.91.2...v0.91.3) (2026-10-08)


### Bug Fixes

* **context:** hand Codex the semi-static context at session start ([6c94584](https://github.com/kovrichard/portable-agent-layer/commit/6c94584844346613fba5c29339a4296951bdbbef))

## [0.91.2](https://github.com/kovrichard/portable-agent-layer/compare/v0.91.1...v0.91.2) (2026-10-08)


### Bug Fixes

* ignore worktrees in jscpd and biome ([26cfa2f](https://github.com/kovrichard/portable-agent-layer/commit/26cfa2fbfa5ab5db5a38629876c4d1056443c7e7))

## [0.91.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.91.0...v0.91.1) (2026-10-08)


### Bug Fixes

* **test:** wait for stop-handler children before removing the test home ([cc44c96](https://github.com/kovrichard/portable-agent-layer/commit/cc44c9693a1438c2197f66a9aced51a4004a2d7d))

# [0.91.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.90.0...v0.91.0) (2026-10-08)


### Bug Fixes

* **cli:** keep "Already up to date" in piped update output ([23737bd](https://github.com/kovrichard/portable-agent-layer/commit/23737bdd6aa5d89fbaa564700ee1627e1cf6ae67))
* **targets:** stop leaking colour codes into piped install output ([69f4913](https://github.com/kovrichard/portable-agent-layer/commit/69f491357bed01d6bc5bc5a679402e1779834f1b))


### Features

* **cli:** add terminal styling primitives for the redesigned CLI ([1b182b5](https://github.com/kovrichard/portable-agent-layer/commit/1b182b57791f83087788e6fa58714029d5ff93b9))
* **cli:** run init, install and update on one live step rail ([343de48](https://github.com/kovrichard/portable-agent-layer/commit/343de487792388f9b1d4367633af7e3e2cf1f27c))
* **doctor:** redesign the report with a health badge and grouped checks ([aa62bd6](https://github.com/kovrichard/portable-agent-layer/commit/aa62bd6ddf442edd9ff40020d49eeeda990b9ac7))

# [0.90.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.89.1...v0.90.0) (2026-10-08)


### Features

* **inference:** run the rule drafter on Haiku 5.5 ([f1bc385](https://github.com/kovrichard/portable-agent-layer/commit/f1bc3850d34c628317e930000dbfddb1af0e7046))
* **rating:** confirm corrections with a dedicated check ([c370225](https://github.com/kovrichard/portable-agent-layer/commit/c37022556a8c28094838bacac75b7e6bb1803496))

## [0.89.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.89.0...v0.89.1) (2026-10-08)


### Bug Fixes

* **cli:** keep adm-zip out of the doctor's startup imports ([29cd5a1](https://github.com/kovrichard/portable-agent-layer/commit/29cd5a1bf5ca9d701a5c8f4039e458e8e235df68))

# [0.89.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.88.1...v0.89.0) (2026-10-08)


### Bug Fixes

* **antigravity:** add command allowlist settings for Antigravity CLI ([cff6b67](https://github.com/kovrichard/portable-agent-layer/commit/cff6b67940f659b26d19a2b1285e98a6b1e76411))
* **cli:** load optional dependencies lazily so the doctor runs without them ([6efcb2a](https://github.com/kovrichard/portable-agent-layer/commit/6efcb2ae05983e17751758b5a35134726faf1524))
* **opencode:** allowlist safe commands ([452c60b](https://github.com/kovrichard/portable-agent-layer/commit/452c60b23be4d7f2362e678295eca27f9f044c01))


### Features

* add antigravity support ([4e4c3e7](https://github.com/kovrichard/portable-agent-layer/commit/4e4c3e79fc5cf322b530ecbc9a4da46efdbb3169))
* **antigravity:** add dev hook support ([8e6165b](https://github.com/kovrichard/portable-agent-layer/commit/8e6165b6797f56119f2455bd345fbc2205110bbc))
* **antigravity:** add subagent support ([2bc4a82](https://github.com/kovrichard/portable-agent-layer/commit/2bc4a828f2d52203134c9b83ff5eb88a4b9d1570))
* **antigravity:** add support for statusline configuration and script management ([4c79684](https://github.com/kovrichard/portable-agent-layer/commit/4c79684a74957e25411ad94817a7441ff1910a92))
* **antigravity:** enhance integration with context digests and ensure rule generation for the Antigravity plugin ([1331863](https://github.com/kovrichard/portable-agent-layer/commit/133186357606b7d1a3bdbead0df6ed3be94eeb2c))
* **antigravity:** implement hooks ([4f3cace](https://github.com/kovrichard/portable-agent-layer/commit/4f3cace60830b70740543ddc7dc767878f16f4f0))
* **antigravity:** implement tool-less inference agent and enhance CLI integration ([2a7b694](https://github.com/kovrichard/portable-agent-layer/commit/2a7b6948f770b9a733c76b7af7658ee788852a75))
* **antigravity:** introduce transcript handling ([ec8456c](https://github.com/kovrichard/portable-agent-layer/commit/ec8456c4d352ec04dcb38cd86090290dd31c3728))

## [0.88.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.88.0...v0.88.1) (2026-10-08)


### Bug Fixes

* **hooks:** treat a subagent's hand-back as system text, not a user turn ([a70bc50](https://github.com/kovrichard/portable-agent-layer/commit/a70bc5032f73d61ef1c903fa22ee71883f20effd))
* **session-name:** strip markdown and prose from the model's name ([5e9ac4a](https://github.com/kovrichard/portable-agent-layer/commit/5e9ac4a0e4f38b65f6e2e2688981cfd3f6281aa1))

# [0.88.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.87.0...v0.88.0) (2026-10-07)


### Features

* **adaptation:** approving a widening replaces its rule's trigger ([e07d189](https://github.com/kovrichard/portable-agent-layer/commit/e07d18937a7f5e4edbb99b37d326d0307281ab3b))
* **adaptation:** prove a widened trigger on the correction its rule missed ([19b9616](https://github.com/kovrichard/portable-agent-layer/commit/19b9616372048c0cc02d80c6bcb608fc2cf51c04))
* **adaptation:** widen an approved rule whose trigger missed a correction ([965c658](https://github.com/kovrichard/portable-agent-layer/commit/965c658ad8819f86eaa8475b5ac72cc48b54eb1a))
* **control-room:** show the trigger a widening replaces ([b00bf46](https://github.com/kovrichard/portable-agent-layer/commit/b00bf46646924cd6bee92c9b46074cc9d7ce9d57))

# [0.87.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.86.3...v0.87.0) (2026-10-07)


### Features

* **adaptation:** draft a rule candidate when a correction repeats ([bd21d12](https://github.com/kovrichard/portable-agent-layer/commit/bd21d12e8ff6a4fd5b62bc0329a37cbb6ff0a034))
* **adaptation:** keep rule candidates until they are proven ([6468a18](https://github.com/kovrichard/portable-agent-layer/commit/6468a18551f530935ac0e54f96be0c90a8c1a6d4))
* **adaptation:** measure what an approved rule did ([7789d8d](https://github.com/kovrichard/portable-agent-layer/commit/7789d8dadfb43317b3237ccc6e8fa3c069324adb))
* **adaptation:** promote proven candidates to drafts ([55678bf](https://github.com/kovrichard/portable-agent-layer/commit/55678bf25f0d5be675c770508daeff1d8f3cefa8))
* **adaptation:** replay a candidate's trigger over the turn log ([dc32080](https://github.com/kovrichard/portable-agent-layer/commit/dc32080a16faca62b4e495e73bc8c443ca54a847))
* **adaptation:** steer with approved rules at prompt and at stop ([cb50429](https://github.com/kovrichard/portable-agent-layer/commit/cb50429bf67a7b74f8a6bc15798d9fdda962f194))
* **control-room:** add the Relationship tab ([508b0aa](https://github.com/kovrichard/portable-agent-layer/commit/508b0aa1537081bc6f02bf5c4251cceaf0290158))
* **control-room:** serve rule decisions and ring the bell for drafts ([761f4a5](https://github.com/kovrichard/portable-agent-layer/commit/761f4a5317af9cd8a3b62192ff15ddd5ba42c9da))
* **rating:** stamp a turn with when its message was sent ([15ceb9d](https://github.com/kovrichard/portable-agent-layer/commit/15ceb9d93130072241e1ad67756c18799880f6a6))
* **rule:** show the check and the proof when reviewing a draft ([a0a3bbf](https://github.com/kovrichard/portable-agent-layer/commit/a0a3bbfb6f09b2c63dce2bbd753616f0f5cc9cec))
* **settings:** add the adaptationRules switch ([fa32b0e](https://github.com/kovrichard/portable-agent-layer/commit/fa32b0ec716887b7b3063e48cfe486a6dca02804))

## [0.86.3](https://github.com/kovrichard/portable-agent-layer/compare/v0.86.2...v0.86.3) (2026-10-06)


### Bug Fixes

* **adaptation:** keep a 30-day log of rated turns ([fe1ab4d](https://github.com/kovrichard/portable-agent-layer/commit/fe1ab4dc6d5b330383cb5dd26a3b09f98a8e722f))
* **rating:** log every labelled turn to the adaptation turn log ([876c92b](https://github.com/kovrichard/portable-agent-layer/commit/876c92b8ecb605e56625a10c96798b881766a621))

## [0.86.2](https://github.com/kovrichard/portable-agent-layer/compare/v0.86.1...v0.86.2) (2026-10-06)


### Bug Fixes

* **adaptation:** store rule drafts and the user's decisions ([44b3515](https://github.com/kovrichard/portable-agent-layer/commit/44b3515a86aae87f94df4a9736ccb0052fcee41a))
* **cli:** approve or deny rule drafts with pal cli rule ([f1dba22](https://github.com/kovrichard/portable-agent-layer/commit/f1dba22f76372534e982573905f48ec66830eb83))
* **skills:** review rule drafts in chat with rule-review ([31aa634](https://github.com/kovrichard/portable-agent-layer/commit/31aa634b0426c732ba1c6f9ad925699c2dd5d2c6))

## [0.86.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.86.0...v0.86.1) (2026-10-06)


### Bug Fixes

* **update:** reinstall in a fresh process after updating ([006c756](https://github.com/kovrichard/portable-agent-layer/commit/006c7567c13c6e84813909dfc7da7550a542b65f))

# [0.86.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.24...v0.86.0) (2026-10-06)


### Bug Fixes

* **deep-research:** relay missing researcher keys to the user ([0db35a6](https://github.com/kovrichard/portable-agent-layer/commit/0db35a6892eca786d6ed75af6f8982925d102585))
* do not count ERROR strings as hook errors ([a0bbcf1](https://github.com/kovrichard/portable-agent-layer/commit/a0bbcf1e1cc02414ecc01cafef9255a2ca606233))
* **doctor:** advise by the login a failed call used ([0618833](https://github.com/kovrichard/portable-agent-layer/commit/06188333ea599542c33b88a7aa00b0c6d6932c4e))
* **frontmatter:** introduce splitFrontmatter utility for improved content parsing ([9db798b](https://github.com/kovrichard/portable-agent-layer/commit/9db798b5731536164f9ee634805df5b6d75b4b63))
* **inference:** keep API keys for claude unless a subscription token is set ([bf4bd26](https://github.com/kovrichard/portable-agent-layer/commit/bf4bd26cb3ad9a82a001b4e746cc3fab0d3cea8e))


### Features

* **codex:** add subagent support ([3a55b96](https://github.com/kovrichard/portable-agent-layer/commit/3a55b9615079f175ddebd98af8513ab8650a02b0))
* **doctor:** warn about PAL keys set in the shell, advertise only inference keys ([da3bd2d](https://github.com/kovrichard/portable-agent-layer/commit/da3bd2de69fb13f469d0e4bf17110f497e7da654))
* **inference:** read credentials from ~/.pal/.env ([59d51f8](https://github.com/kovrichard/portable-agent-layer/commit/59d51f8e3035758a20824f2e98f569679099a445))
* **skills:** give shipped skills ~/.pal/.env ([e098b14](https://github.com/kovrichard/portable-agent-layer/commit/e098b1443756aae0888ecbed10c35c0730f3adff))

## [0.85.24](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.23...v0.85.24) (2026-10-06)


### Bug Fixes

* **doctor:** name the model background inference uses ([fe2b469](https://github.com/kovrichard/portable-agent-layer/commit/fe2b46975ce756f9eb9eba13818a0989e51352a2))
* **doctor:** show why a probed inference route failed ([935068c](https://github.com/kovrichard/portable-agent-layer/commit/935068c912b99ca4ac40323876ee15d4ea9d9e43))
* **doctor:** warn when Cursor's free plan has a named model set ([bd8da10](https://github.com/kovrichard/portable-agent-layer/commit/bd8da10c348da54e1fc00c6e9ef6eb4b7771af22))
* **inference:** pick each provider's model from a size tier ([59655c2](https://github.com/kovrichard/portable-agent-layer/commit/59655c2f0d0960f65b5ed7bfa1832679b4ac2ecd))

## [0.85.23](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.22...v0.85.23) (2026-10-06)


### Bug Fixes

* **docs:** document the hook injection budget ([1fb8bdf](https://github.com/kovrichard/portable-agent-layer/commit/1fb8bdfa6e335625db75c1f1319737558675f48d))

## [0.85.22](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.21...v0.85.22) (2026-10-05)


### Bug Fixes

* **eval:** add a reaction eval for correction detection ([bbcec6e](https://github.com/kovrichard/portable-agent-layer/commit/bbcec6e0463139769e22b706110810fe52ed62ad))
* **eval:** evaluate the reaction prompt the rater ships ([b864c98](https://github.com/kovrichard/portable-agent-layer/commit/b864c9885678a82c8c3d16fcd5de1d4744e458f8))
* **eval:** remove the sentiment eval ([7b7cc40](https://github.com/kovrichard/portable-agent-layer/commit/7b7cc401c7b3d39216ceefa0d5c5a20b2a8d841d))
* **eval:** tell the reaction prompt which follow-ups are not corrections ([5a33d9f](https://github.com/kovrichard/portable-agent-layer/commit/5a33d9f8434f8f4885b2f8f24c8f78fee73c0e8c))
* **rating:** rate the reaction to the reply, not the message's tone ([85be8c8](https://github.com/kovrichard/portable-agent-layer/commit/85be8c8f9f304b35adec6ee46d9fb100ec033a95))

## [0.85.21](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.20...v0.85.21) (2026-10-05)


### Bug Fixes

* **eval:** run promptfoo under Bun ([ebbd94d](https://github.com/kovrichard/portable-agent-layer/commit/ebbd94dc5c07bbae8a6f9f9a50fa231e3882dbcd))
* **skills:** point eval-prompt at the claude CLI route and private data ([d8e5a0a](https://github.com/kovrichard/portable-agent-layer/commit/d8e5a0a7e2fb870e699e77f4f8f61a70ad74a3eb))

## [0.85.20](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.19...v0.85.20) (2026-10-05)


### Bug Fixes

* **claims:** require git to back a claim about what is pushed or merged ([17717a4](https://github.com/kovrichard/portable-agent-layer/commit/17717a4340e78c046e1ff3d261ae0bdaab1c7b98)), closes [#55](https://github.com/kovrichard/portable-agent-layer/issues/55)

## [0.85.19](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.18...v0.85.19) (2026-10-05)


### Bug Fixes

* **context:** tell the agent with every prompt whether the work here is shipped ([75e3add](https://github.com/kovrichard/portable-agent-layer/commit/75e3addd53a75584bd7f3f0d107e4fa09603e7c8))

## [0.85.18](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.17...v0.85.18) (2026-10-05)


### Bug Fixes

* **install:** fail CI when PAL stops shipping something it never cleans up ([0633bf5](https://github.com/kovrichard/portable-agent-layer/commit/0633bf56d7571bc09b7271e55fd94c7398d4bd08))

## [0.85.17](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.16...v0.85.17) (2026-10-05)


### Bug Fixes

* **ci:** run the doctor fix proofs ([c971f35](https://github.com/kovrichard/portable-agent-layer/commit/c971f35484a08d0337a0e104542dd725c0ca0f34))
* **doctor:** point a pal that Bun installed at PATH, not at a reinstall ([6247248](https://github.com/kovrichard/portable-agent-layer/commit/6247248e925dee41dd2f67a8d81511b689c693c4))
* **doctor:** prove every fix PAL prints clears its finding ([3064008](https://github.com/kovrichard/portable-agent-layer/commit/3064008a2a50adc6b016af22a2a87d1245e46320))
* **doctor:** say which fix commands belong to PAL ([8d68100](https://github.com/kovrichard/portable-agent-layer/commit/8d681003b14930487ae2e0cfcd27626d64380723))
* **install:** install only missing production dependencies in package mode ([7e59e20](https://github.com/kovrichard/portable-agent-layer/commit/7e59e20ad4a1e0b6891281175f4d82f223d6fd81))

## [0.85.16](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.15...v0.85.16) (2026-10-05)


### Bug Fixes

* **install:** apply pending migrations before installing ([4bed9e5](https://github.com/kovrichard/portable-agent-layer/commit/4bed9e56158a26933c31d38eb30ce7f220df5de7))
* **migrate:** make migrations the only code that knows PAL's past ([687c51d](https://github.com/kovrichard/portable-agent-layer/commit/687c51df16006230243503a6cbdb86aff2b5cb8a))

## [0.85.15](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.14...v0.85.15) (2026-10-05)


### Bug Fixes

* **install:** end init and install with the doctor's report ([6dacaa6](https://github.com/kovrichard/portable-agent-layer/commit/6dacaa624c0ba419e88b3649178a83153ad1a9a4))
* **install:** install the Chromium build the doctor checks for ([8068514](https://github.com/kovrichard/portable-agent-layer/commit/806851499b1dcb35abd6831b1ec99f5121071cb3))

## [0.85.14](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.13...v0.85.14) (2026-10-05)


### Bug Fixes

* **doctor:** list a retired settings key once, under its migration ([34f9043](https://github.com/kovrichard/portable-agent-layer/commit/34f9043a6db60b5c5d1f2c217f025bd81be373ff))
* **doctor:** say when a hook last failed, and soften a login already fixed ([159b944](https://github.com/kovrichard/portable-agent-layer/commit/159b944896742114b40a0dc80a4135926e0b5417))

## [0.85.13](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.12...v0.85.13) (2026-10-04)


### Bug Fixes

* **docs:** put pal on PATH with bun link in repo mode ([bc8839c](https://github.com/kovrichard/portable-agent-layer/commit/bc8839c77bb07d8a77be745352e79b424c8c8306))
* **doctor:** link a repo checkout when pal is not on PATH ([6ee06bf](https://github.com/kovrichard/portable-agent-layer/commit/6ee06bfa5630230f84447302c72fbdbeff94341f))
* **doctor:** name an expired Claude login and point at setup-token ([d3a793c](https://github.com/kovrichard/portable-agent-layer/commit/d3a793cd8a81549825f08873fb29e790fe4424d0))
* **install:** drop PAL hooks whose script no longer exists ([4de7fcb](https://github.com/kovrichard/portable-agent-layer/commit/4de7fcb91d81d506fed0e29b26bf6203bfe1c73a))
* **migrate:** remove settings older templates wrote and PAL no longer reads ([54c02c0](https://github.com/kovrichard/portable-agent-layer/commit/54c02c067942ffe365fe1826f8170371a845eed5))

## [0.85.12](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.11...v0.85.12) (2026-10-04)


### Bug Fixes

* **doctor:** check that dependencies resolve, not that a folder exists ([2aabaca](https://github.com/kovrichard/portable-agent-layer/commit/2aabaca4b2f0983a4a9015f66927a279fbdc258e))

## [0.85.11](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.10...v0.85.11) (2026-10-04)


### Bug Fixes

* **doctor:** report problems with the command that fixes each ([d8fbf0a](https://github.com/kovrichard/portable-agent-layer/commit/d8fbf0a39939821a62e0b3fd76a5d9ef80d07aee))

## [0.85.10](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.9...v0.85.10) (2026-10-04)


### Bug Fixes

* **skills:** run the PDF tools under Bun, and drop the Node requirement ([8017cee](https://github.com/kovrichard/portable-agent-layer/commit/8017cee733da38dd24fd9f4c533199c04e7ac024))

## [0.85.9](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.8...v0.85.9) (2026-10-04)


### Bug Fixes

* **projects:** move parked history into its project as soon as it is bound ([a17443d](https://github.com/kovrichard/portable-agent-layer/commit/a17443da02eccf58e5332beb54521679595ff7f8))

## [0.85.8](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.7...v0.85.8) (2026-10-04)


### Bug Fixes

* **doctor:** check git and gh, with the install command for each platform ([6c26949](https://github.com/kovrichard/portable-agent-layer/commit/6c2694938563b21d2adc280dc5b34fcabddf26e0))

## [0.85.7](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.6...v0.85.7) (2026-10-04)


### Bug Fixes

* **claim-check:** log each result claim at stop and report the unbacked ones ([8f1d526](https://github.com/kovrichard/portable-agent-layer/commit/8f1d5262bda0fccd7c492fb54fa746369a7f0b05))
* **claim-check:** send an unbacked result claim back once, when opted in ([5a5a056](https://github.com/kovrichard/portable-agent-layer/commit/5a5a0563fc13cdc69690f652357b928c5db09093))
* **claim-check:** tell a backed result claim from an unbacked one ([60c0fd6](https://github.com/kovrichard/portable-agent-layer/commit/60c0fd694ca872b23e7dc1e90b913d3247d6a523))

## [0.85.6](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.5...v0.85.6) (2026-10-04)


### Bug Fixes

* **interaction:** keep approvals read before the split out of the figures ([8439079](https://github.com/kovrichard/portable-agent-layer/commit/8439079149115d4ca8b6b594c72ee110e4e5c9eb))
* **interaction:** read a go-ahead apart from approval ([3cdc7d3](https://github.com/kovrichard/portable-agent-layer/commit/3cdc7d397b03bbba8460cde7031ae1da4074d781))
* **reaction-audit:** label go-ahead apart from approval ([01bc651](https://github.com/kovrichard/portable-agent-layer/commit/01bc651a50cabd270e9cadc27e22c7931688e401))

## [0.85.5](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.4...v0.85.5) (2026-10-04)


### Bug Fixes

* **interaction:** check whether a hint changed the next reply ([9043eed](https://github.com/kovrichard/portable-agent-layer/commit/9043eed23244831b50747da347c52a88d9f083a6))
* **interaction:** learn which reply shapes the user approves ([3797f45](https://github.com/kovrichard/portable-agent-layer/commit/3797f453293ed18ef48b861d6a26a377c2bff8c4))
* **test:** date the retrieval fixture relative to now ([92f3ff7](https://github.com/kovrichard/portable-agent-layer/commit/92f3ff7bbeb7beceef0b7474e4a5726ff7b6062d))

## [0.85.4](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.3...v0.85.4) (2026-10-04)


### Bug Fixes

* **test:** give the control room page build a minute, not five seconds ([5131922](https://github.com/kovrichard/portable-agent-layer/commit/5131922ce9c6ca815d9e5a635d3d8f648fde9a49)), closes [#39](https://github.com/kovrichard/portable-agent-layer/issues/39)

## [0.85.3](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.2...v0.85.3) (2026-10-04)


### Bug Fixes

* **context:** keep due reminders until a reply passes them on ([8493c11](https://github.com/kovrichard/portable-agent-layer/commit/8493c11717c5d6336ca04f17724d7e4eb6809d4e))
* **context:** ship due reminders off until they are fit to release ([0052912](https://github.com/kovrichard/portable-agent-layer/commit/005291263dd1cf6e1ad1112b396324d0b7572f38))
* **test:** date the retrieval fixture relative to now ([c4b3a55](https://github.com/kovrichard/portable-agent-layer/commit/c4b3a5558854406399c1c371ffcb8c84fca9b830))
* **test:** reset the settings cache before each context-build test ([cb02e63](https://github.com/kovrichard/portable-agent-layer/commit/cb02e63d7446e80f47824c572cb91d411d4db7c6))

## [0.85.2](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.1...v0.85.2) (2026-10-02)


### Bug Fixes

* **interaction:** catch corrections that dispute what the reply claimed ([2555c7f](https://github.com/kovrichard/portable-agent-layer/commit/2555c7f92de5224352652b62f09726acdd515d14))
* **interaction:** never read a failure report as approval ([0280633](https://github.com/kovrichard/portable-agent-layer/commit/0280633ba6c04dbf5436e66995c4d0aec0957d4b))
* **interaction:** read approvals that open with an acknowledgement or a short go-ahead ([58e0324](https://github.com/kovrichard/portable-agent-layer/commit/58e03249ec7c711962842580532ccaeac6a01163))

## [0.85.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.85.0...v0.85.1) (2026-10-02)


### Bug Fixes

* **opencode:** keep PAL's instructions out of background inference ([cfd0be9](https://github.com/kovrichard/portable-agent-layer/commit/cfd0be9586c328d721d1a9a9955b2f2844a76da1))

# [0.85.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.84.5...v0.85.0) (2026-10-02)


### Bug Fixes

* **inference:** write failures to the log before inference returns ([5f97dcf](https://github.com/kovrichard/portable-agent-layer/commit/5f97dcf9a9a5338f2e4521e959cddf6c18e4d1fa))
* **opencode:** end the turn only when the session goes idle ([24c1bc2](https://github.com/kovrichard/portable-agent-layer/commit/24c1bc203d9d449669266350efa1d0242b5f3804))
* **opencode:** log only session events in debug mode ([2dc2c55](https://github.com/kovrichard/portable-agent-layer/commit/2dc2c55164b90dfdf7809f7608b7fda6e6860536))


### Features

* **doctor:** warn when opencode has no pinned background model ([01681f3](https://github.com/kovrichard/portable-agent-layer/commit/01681f329f14808e5571ce5b6d1bbf21c23ca1e8))

## [0.84.5](https://github.com/kovrichard/portable-agent-layer/compare/v0.84.4...v0.84.5) (2026-10-02)


### Bug Fixes

* **codex:** read Codex's conversation file at stop ([b486448](https://github.com/kovrichard/portable-agent-layer/commit/b486448cc17cabe72fbd31238da7bf55ca0a9931))

## [0.84.4](https://github.com/kovrichard/portable-agent-layer/compare/v0.84.3...v0.84.4) (2026-10-02)


### Bug Fixes

* **cursor:** stop the Claude-registered hooks running PAL a second time ([e980cda](https://github.com/kovrichard/portable-agent-layer/commit/e980cda79cd54ba30c20f25ebd4850a8565e03d8))

## [0.84.3](https://github.com/kovrichard/portable-agent-layer/compare/v0.84.2...v0.84.3) (2026-10-02)


### Bug Fixes

* **copilot:** never rewrite VS Code settings PAL cannot parse as JSON ([bdbfdfa](https://github.com/kovrichard/portable-agent-layer/commit/bdbfdfa171f864ffb6658b08cc3449722b7763ef))

## [0.84.2](https://github.com/kovrichard/portable-agent-layer/compare/v0.84.1...v0.84.2) (2026-10-02)


### Bug Fixes

* **hooks:** run the Copilot CLI stop once its reply is in the transcript ([1ea8d42](https://github.com/kovrichard/portable-agent-layer/commit/1ea8d42324fc5c8d3cd958244e2dacfbdd71ee1c))

## [0.84.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.84.0...v0.84.1) (2026-10-01)


### Bug Fixes

* **cursor:** detect cursor-agent before cursor ([8f7f439](https://github.com/kovrichard/portable-agent-layer/commit/8f7f439e369c3011df5db648256d2f2b91bd5778))

# [0.84.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.83.0...v0.84.0) (2026-10-01)


### Features

* **interaction:** break the report down by agent ([17f05d8](https://github.com/kovrichard/portable-agent-layer/commit/17f05d8088bb89ab7ac1090db3c4da59d76dfe72))

# [0.83.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.82.0...v0.83.0) (2026-10-01)


### Bug Fixes

* **hooks:** file the final reply when the transcript can't be read ([a66d6eb](https://github.com/kovrichard/portable-agent-layer/commit/a66d6ebf5f85ea08df86be50510650ae129141d9))
* **hooks:** hand VS Code its prompt context as hookSpecificOutput ([d667451](https://github.com/kovrichard/portable-agent-layer/commit/d6674515294eb5d6c46a13efc5432fec83df493a))
* **hooks:** keep offering Cursor its prompt context ([7004c30](https://github.com/kovrichard/portable-agent-layer/commit/7004c309f77fefa3f83f93d96ae6a6b6b8bfcf21))
* **hooks:** read Cursor's conversation id when a turn stops ([7b9572c](https://github.com/kovrichard/portable-agent-layer/commit/7b9572c2d7de45f01c24a0b762544e6c8cdefe2a))
* **hooks:** send no per-turn context to agents that drop it ([41ff176](https://github.com/kovrichard/portable-agent-layer/commit/41ff176672f56011cdc6b6eff638136b80e5b926))


### Features

* **hooks:** file Cursor's reply from afterAgentResponse ([ae4cb4c](https://github.com/kovrichard/portable-agent-layer/commit/ae4cb4c767cc82f6c0eb85427f76dd69bfc2ab1a))
* **hooks:** hand the Copilot CLI its prompt context on userPromptTransformed ([83c4d48](https://github.com/kovrichard/portable-agent-layer/commit/83c4d48c150485f5107b79c2f4ee47bd04b97b09))

# [0.82.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.81.1...v0.82.0) (2026-10-01)


### Features

* **interaction:** report whether replies change while a label is active ([eedb409](https://github.com/kovrichard/portable-agent-layer/commit/eedb40952aad1a1702d332faf79f46660d58cd6f))

## [0.81.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.81.0...v0.81.1) (2026-10-01)


### Bug Fixes

* **interaction:** read go-aheads and topic changes the way users write them ([a0d03ee](https://github.com/kovrichard/portable-agent-layer/commit/a0d03ee6baf30774fb367b1a7f0bb96d9c0b97b7))

# [0.81.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.80.0...v0.81.0) (2026-10-01)


### Bug Fixes

* **interaction:** a subagent hand-back is not a user turn ([ca067a1](https://github.com/kovrichard/portable-agent-layer/commit/ca067a1c7a358b3d3fc04c5427a4dcfb07d1a46e))


### Features

* **interaction:** keep a rolling sample of labelled messages for auditing the rules ([809ac71](https://github.com/kovrichard/portable-agent-layer/commit/809ac71443fda168bfe4cee8e66c69e3fca98f5c))
* **interaction:** maintainer audit of the reaction rules ([f07dbaf](https://github.com/kovrichard/portable-agent-layer/commit/f07dbafeeae0ebc58599f6e8bf6b2c445084147b))
* **interaction:** read how each message received the previous reply ([014ca40](https://github.com/kovrichard/portable-agent-layer/commit/014ca40d498dbfa86c084934a67afda083e19b4b))

# [0.80.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.79.3...v0.80.0) (2026-10-01)


### Bug Fixes

* **relationship:** keep yesterday's notes on the first of the month ([fdbf26b](https://github.com/kovrichard/portable-agent-layer/commit/fdbf26b2b201f69af369d78bc6b2e1830b945aa9))


### Features

* **interaction:** measure each user turn and tell the agent when the pattern changes ([db7a657](https://github.com/kovrichard/portable-agent-layer/commit/db7a65739812aad85376d7b67fa80b296907d58c))

## [0.79.3](https://github.com/kovrichard/portable-agent-layer/compare/v0.79.2...v0.79.3) (2026-09-30)


### Bug Fixes

* **context:** leave session intelligence out of the startup context ([a4c7da8](https://github.com/kovrichard/portable-agent-layer/commit/a4c7da88b009e21745c431b4e83734deff062961))
* **handoff:** drop handoffs older than the week the reader shows ([371ea48](https://github.com/kovrichard/portable-agent-layer/commit/371ea485af46a1e97b45c5ee362fa3b76f8f96b4))
* **history:** keep one entry per session, its latest summary ([3d7289d](https://github.com/kovrichard/portable-agent-layer/commit/3d7289d4dc4457bdbf64e55cddf5a66eff1a384f))
* **stop:** take the final reply from the agent, not the transcript file ([3ab600e](https://github.com/kovrichard/portable-agent-layer/commit/3ab600eed26e40a405ad65cc8f0ab6c76e1c43f5))

## [0.79.2](https://github.com/kovrichard/portable-agent-layer/compare/v0.79.1...v0.79.2) (2026-09-30)


### Bug Fixes

* **context:** drop the session history section from startup ([d9b1f04](https://github.com/kovrichard/portable-agent-layer/commit/d9b1f04faea7c941a9c8dc53f31fdade81425438))
* **context:** leave ratings to the self-model ([84b46c1](https://github.com/kovrichard/portable-agent-layer/commit/84b46c1999fb541fa7d77063ded597a381d1356d))
* **context:** mark the project the session started in as here ([98b001a](https://github.com/kovrichard/portable-agent-layer/commit/98b001ad8c6b9fc9258810fd7f373561f5fa36c6))
* **context:** show the due reminders once a day, not every session ([ae86470](https://github.com/kovrichard/portable-agent-layer/commit/ae86470d859cef58af975e29bc550de70bebf65a))
* **projects:** inject whole facts within a budget, not the first three lines ([804cabb](https://github.com/kovrichard/portable-agent-layer/commit/804cabb7443301baa70b7946cac598bb22539514))
* **session-intelligence:** file history under the folder the session started in ([cb75a0f](https://github.com/kovrichard/portable-agent-layer/commit/cb75a0f90032bbc67075f1d5807009aaddbc8292))
* **session-intelligence:** keep failed summaries out of the project history ([c088bd0](https://github.com/kovrichard/portable-agent-layer/commit/c088bd075d4ff3dff5a1780f65f0a3d7ed10a4df))
* **session-intelligence:** summarise the handoff after every new message ([bcb024e](https://github.com/kovrichard/portable-agent-layer/commit/bcb024e8d91edeafa9f8abe8d5a5cd6ac6dc819b))
* **test:** wait for detached stop handlers to release the temp home on Windows ([450b163](https://github.com/kovrichard/portable-agent-layer/commit/450b1633d50d17da90ebb29ed04d160dddacbb90))

## [0.79.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.79.0...v0.79.1) (2026-09-30)


### Bug Fixes

* **install:** actually turn off Claude's own memory ([f652e78](https://github.com/kovrichard/portable-agent-layer/commit/f652e78e35d0f20f67388f045fc4b08955ba927e))
* **test:** build the package-install fixture without a clone ([ad42181](https://github.com/kovrichard/portable-agent-layer/commit/ad42181e98c8370d13a045654c9ba522e941d9c2))

# [0.79.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.78.3...v0.79.0) (2026-09-30)


### Bug Fixes

* **analyze:** ask the agent's CLI for recommendations, not only an API key ([1258c54](https://github.com/kovrichard/portable-agent-layer/commit/1258c54f42fe086d2d8889ab9761722d7f07b955))
* **context:** drop the Other Recent Learnings block ([e60e2e2](https://github.com/kovrichard/portable-agent-layer/commit/e60e2e20408e510ce34c52274afcb76bca4fd7e0))
* **context:** skip context on resume only for agents known to replay it ([96f5822](https://github.com/kovrichard/portable-agent-layer/commit/96f5822f0fdbaf41164a64c659c45043f2292cc2))
* **context:** skip session-start context on resume, and the handoff on compact ([3299174](https://github.com/kovrichard/portable-agent-layer/commit/3299174b36dccf44249c11809e14949c2da63605))


### Features

* **context:** each recent project carries its last session; quiet ones collapse ([c16cd68](https://github.com/kovrichard/portable-agent-layer/commit/c16cd68a3ec4c696b75e1be5b8597da18484c612))
* **context:** handoffs follow the start folder; show the latest one from elsewhere ([6caf509](https://github.com/kovrichard/portable-agent-layer/commit/6caf5097917c8a36cd8df4bd40b6ff5589a3e5fd))
* **handoff:** model-judged status and done/next/waiting summary ([356ecb3](https://github.com/kovrichard/portable-agent-layer/commit/356ecb3c217e54b3b39418a24c4f636601961434))

## [0.78.3](https://github.com/kovrichard/portable-agent-layer/compare/v0.78.2...v0.78.3) (2026-09-30)


### Bug Fixes

* **algorithm-review:** nudge a maintainer on a package install ([3f2fc37](https://github.com/kovrichard/portable-agent-layer/commit/3f2fc37740522fbfaa2fc7636d3ab56b2e3df87b))
* **auto-update:** let a clean run retry after an hour, not a day ([2253c1e](https://github.com/kovrichard/portable-agent-layer/commit/2253c1e801fb26ff2e00d076da06c7705646ebfd))
* **docs:** match the documented injection order to buildSystemReminder ([d8d12b6](https://github.com/kovrichard/portable-agent-layer/commit/d8d12b6ffd8d5cf6ae4f5c1acd3d9e69bde7d6bd))
* **doctor:** read hook errors from the log the logger writes ([5f687e2](https://github.com/kovrichard/portable-agent-layer/commit/5f687e2b112b4e45d8254c3bc7adf8f034cae702))
* **failures:** tag digest lessons with their own project ([b6740e7](https://github.com/kovrichard/portable-agent-layer/commit/b6740e716f1fb2466b918f9cdd9f9bdc29eec9db))
* **handoff:** use the handoff session intelligence already writes ([4c64792](https://github.com/kovrichard/portable-agent-layer/commit/4c64792e318e0d76e394a17117653a7007f6cce2))
* **inference:** key cached binary lookups by PATH ([8847451](https://github.com/kovrichard/portable-agent-layer/commit/88474511e6c718a540569a9596b3a02e7e27d8dc))
* **pal-reflect:** run reflect through a pal cli verb ([695cb57](https://github.com/kovrichard/portable-agent-layer/commit/695cb57c4172c28a4a1a76303a61e743b396cbad))
* **relationship:** scope session notes to the project they came from ([e8c8f0a](https://github.com/kovrichard/portable-agent-layer/commit/e8c8f0abe1e8cf70b1f380da4b2e58e55a8f43a0))
* **retrieval:** notice new lessons when deciding the index is stale ([ba715b4](https://github.com/kovrichard/portable-agent-layer/commit/ba715b46bdfadb64eb5f697994ae59af007e02a3))
* **security:** block recursive deletes of root or home, not every absolute path ([65ce63c](https://github.com/kovrichard/portable-agent-layer/commit/65ce63cbaaa6e3d29e82a4cc82c37924f1ef5af3))
* **security:** split commands only on unquoted separators ([dfd4542](https://github.com/kovrichard/portable-agent-layer/commit/dfd4542c5bba832d49ac2d2e5cba7fb53e2df257))
* **self-model:** accept the --agent flag detached spawns append ([73d92b8](https://github.com/kovrichard/portable-agent-layer/commit/73d92b85f5e6bd3a60c3f0c10170a54da840a996))
* **settings:** key the settings cache by the file it came from ([08c90b5](https://github.com/kovrichard/portable-agent-layer/commit/08c90b52441ec69537b63d04a87d82d33e7329e0))
* **test:** keep the suite out of the real ~/.pal ([1e78a82](https://github.com/kovrichard/portable-agent-layer/commit/1e78a82be4db749168e0c2c4bcebc148b3ff4e85))

## [0.78.2](https://github.com/kovrichard/portable-agent-layer/compare/v0.78.1...v0.78.2) (2026-09-23)


### Bug Fixes

* **security:** protect PAL's real directories, not any folder with their name ([090dd23](https://github.com/kovrichard/portable-agent-layer/commit/090dd233cfc7a841ae47c81b255751dd0d44ac7a)), closes [#13](https://github.com/kovrichard/portable-agent-layer/issues/13)

## [0.78.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.78.0...v0.78.1) (2026-09-23)


### Bug Fixes

* **cli:** launch any of the five terminal agents from bare pal ([64ecfb4](https://github.com/kovrichard/portable-agent-layer/commit/64ecfb49f7465c0e8686015b5fafddbd3d711b97))
* judge board staleness against its own clock; run fake rtk with bun ([1cfebfd](https://github.com/kovrichard/portable-agent-layer/commit/1cfebfd7b59176605edff2564d8c2db90d5d9e74))

# [0.78.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.77.0...v0.78.0) (2026-09-17)


### Features

* implement session close auto-update mechanism ([f92830c](https://github.com/kovrichard/portable-agent-layer/commit/f92830c89b118e6bcd949fb6066af981a05e7bb5))

# [0.77.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.76.1...v0.77.0) (2026-09-16)


### Features

* introduce optional auto update ([e67a2fd](https://github.com/kovrichard/portable-agent-layer/commit/e67a2fdab1483d649f110a06b794a26fc32f6f57))

## [0.76.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.76.0...v0.76.1) (2026-09-14)


### Bug Fixes

* **projects:** file session history under its project, not the cwd's name ([#11](https://github.com/kovrichard/portable-agent-layer/issues/11)) ([09cec7b](https://github.com/kovrichard/portable-agent-layer/commit/09cec7bb27f721f8180dfe2b4ef96a5e66a6acb3))

# [0.76.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.75.1...v0.76.0) (2026-09-10)


### Bug Fixes

* **agent:** fall back to an installed CLI instead of assuming claude ([2733104](https://github.com/kovrichard/portable-agent-layer/commit/2733104abddda9d52b4340ee64344fbfb4d69b8c))
* **assets:** invoke PAL tools as `pal cli`, not through a tilde path ([018f5ad](https://github.com/kovrichard/portable-agent-layer/commit/018f5adbc98f71124520380a1ddef4faecb0b2e1))
* **cli:** let `skill doctor` take a directory, as its usage string promises ([48871d1](https://github.com/kovrichard/portable-agent-layer/commit/48871d103bb9bb8009fb2025ce8ab824d6f8bb02))
* **paths:** expand tildes in one place and make it structural ([1b5834f](https://github.com/kovrichard/portable-agent-layer/commit/1b5834f99fe49d8bc88c21b3ea9a812d6f6286ca))
* **paths:** expand tildes in the entry points the klint rule could not see ([7ca1c17](https://github.com/kovrichard/portable-agent-layer/commit/7ca1c17ec63f64de6ccaf9fd0663c8e3b833dc86))
* **skills:** refer to scripts according to the new schema ([91a27d7](https://github.com/kovrichard/portable-agent-layer/commit/91a27d7dc67a99d7a9cd3a08c3b7103e25b65098))
* **test:** resolve a skill's .mjs tool by its source, not by a build artifact ([01ebd2f](https://github.com/kovrichard/portable-agent-layer/commit/01ebd2fea2c40a90f4c5f57a23c6e8efb3f11a36))
* **which:** reject a directory that shares a binary's name ([8076bb7](https://github.com/kovrichard/portable-agent-layer/commit/8076bb7997a05aa25fefea63ffe998aba6a3ea91))


### Features

* **cli:** surface built-in and skill tools as `pal cli` verbs ([657de7f](https://github.com/kovrichard/portable-agent-layer/commit/657de7fa42d02e3a1ac7f26d2424af23842af346))

## [0.75.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.75.0...v0.75.1) (2026-09-09)


### Bug Fixes

* **agent:** fall back to an installed CLI instead of assuming claude ([3b07ec6](https://github.com/kovrichard/portable-agent-layer/commit/3b07ec60533eaa31a578325e362a3d9e7b150ed2))
* **which:** reject a directory that shares a binary's name ([941607c](https://github.com/kovrichard/portable-agent-layer/commit/941607c29882dece8455d72f827418e9875fd5e4))

# [0.75.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.74.0...v0.75.0) (2026-09-09)


### Bug Fixes

* **inference:** declare the active agent to detached children ([7f4cf36](https://github.com/kovrichard/portable-agent-layer/commit/7f4cf36101fc9be15055e863a84922f4c2c42435))


### Features

* **cli:** print the installed version ([fc01773](https://github.com/kovrichard/portable-agent-layer/commit/fc017735375c778ba01a563e62835a3e51fdea00))

# [0.74.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.73.0...v0.74.0) (2026-09-07)


### Features

* **server:** add restart command to control room and enhance server management ([607db05](https://github.com/kovrichard/portable-agent-layer/commit/607db056bbbfe331603392bbc52eda90ac5822bc))

# [0.73.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.72.0...v0.73.0) (2026-09-07)


### Bug Fixes

* build page correctly ([d4e2248](https://github.com/kovrichard/portable-agent-layer/commit/d4e224809a0004be511982526cf4eab69ffd4dd6))
* **goal-links:** enhance evaluation prompts and assertions for goal and waiting-on features ([e9e9199](https://github.com/kovrichard/portable-agent-layer/commit/e9e9199c21b3d99ced318cbdbf2f97dea181b254))
* reload before tests ([3b19ba7](https://github.com/kovrichard/portable-agent-layer/commit/3b19ba7b53b684a78fbc7dfd945e61e5504ead9d))


### Features

* **control-room:** add goal-linking and waiting-on evaluation features ([9358c60](https://github.com/kovrichard/portable-agent-layer/commit/9358c602d955d4ccb968cf9540c6dab7d6034a87))
* **control-room:** add placement feature and enhance project management ([0843410](https://github.com/kovrichard/portable-agent-layer/commit/0843410e80b070743ddee0ff6bda501bd72ca3dd))
* **control-room:** enhance project detail and summary features ([367dc6e](https://github.com/kovrichard/portable-agent-layer/commit/367dc6ec97c59a8d09ec0e86e4e23dfaac86714a))
* **control-room:** integrate Vite for UI build process and enhance control room features ([de361a7](https://github.com/kovrichard/portable-agent-layer/commit/de361a78558b33c855bff72fefbf70b2ad2a680a))
* **control-room:** introduce attention management and snooze functionality ([81e659f](https://github.com/kovrichard/portable-agent-layer/commit/81e659f838312012c6a0b93ef0724fb621773901))
* enhance control room UI with new components and layout improvements ([e84f45e](https://github.com/kovrichard/portable-agent-layer/commit/e84f45e92c4f46217e95d569410d05d21f6811e5))
* update dependencies and refactor control room UI ([77942e7](https://github.com/kovrichard/portable-agent-layer/commit/77942e7e71ebff1a64b7da25d960838a2ceb4e5b))

# [0.72.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.71.0...v0.72.0) (2026-09-06)


### Bug Fixes

* **test:** build the expected report path with the platform's separator ([55aeb09](https://github.com/kovrichard/portable-agent-layer/commit/55aeb095284aa2d0f4ba2f911c3742c0e33931f4))
* **test:** stop the Copilot context test writing to the real home ([144217a](https://github.com/kovrichard/portable-agent-layer/commit/144217a4aef96b30cc8229f19bdc34e0ec30c3b4))


### Features

* **ledger:** record refusals as a blocked outcome ([082ac26](https://github.com/kovrichard/portable-agent-layer/commit/082ac260ddea0f59bec8dd2712aa05865bd5062e))

# [0.71.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.70.0...v0.71.0) (2026-09-06)


### Bug Fixes

* **test:** key the handoff-note fixture by the resolved cwd ([d1cc313](https://github.com/kovrichard/portable-agent-layer/commit/d1cc313a79d2147de1631a8f33decc0d39e28930))


### Features

* **control-room:** make the page a morning screen, ranked from files ([e2afec4](https://github.com/kovrichard/portable-agent-layer/commit/e2afec49ac6ce289375f7fef0da427cfbea4ed2a))
* **control-room:** replace the ledger page with a control room to open before a terminal ([9acc744](https://github.com/kovrichard/portable-agent-layer/commit/9acc7449173869242e06e93c08e0868852fa51fe))
* **hooks:** carry the wall clock on every prompt, not just at session start ([bb5775e](https://github.com/kovrichard/portable-agent-layer/commit/bb5775ec4e1d942dfba8c0adcabac6d9d9c24c05))
* **onboarding:** move personal context out of install and into an interview ([7fc8e14](https://github.com/kovrichard/portable-agent-layer/commit/7fc8e14e4b38e9c0074614c3bb7d14d23343692e))

# [0.70.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.69.0...v0.70.0) (2026-09-05)


### Features

* **ledger:** serve the action ledger as a local page: pal cli server start|stop|status ([8aa4e7c](https://github.com/kovrichard/portable-agent-layer/commit/8aa4e7c5eace7575af64bad87f801d42cc511bc0))

# [0.69.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.68.0...v0.69.0) (2026-09-05)


### Bug Fixes

* **hooks:** identify the running agent from the host, not the config file that registered the hook ([20ad4a0](https://github.com/kovrichard/portable-agent-layer/commit/20ad4a04f40f8c5d791c3bb00f8885b362872898))
* **project:** keep every paragraph of a multi-paragraph ISC instead of silently storing the first ([df96efb](https://github.com/kovrichard/portable-agent-layer/commit/df96efbf9efbe9fe9527bf38cf2391611065adda))


### Features

* **ledger:** query the ledger by project, window and actor ([187de45](https://github.com/kovrichard/portable-agent-layer/commit/187de45f62e9d38bb7efcdc7969915b8d986554b))
* **ledger:** say which action undid a change, not just that one did ([9a52478](https://github.com/kovrichard/portable-agent-layer/commit/9a52478b8be7273859084984c78e8aca316a928d))

# [0.68.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.67.0...v0.68.0) (2026-09-05)


### Bug Fixes

* **copilot:** deliver session context through the channel the CLI reads ([4414c4f](https://github.com/kovrichard/portable-agent-layer/commit/4414c4fdcc19ca3839524fdd13fa176406c80731))
* **hooks:** declare the agent by flag instead of a shell prefix ([584c68e](https://github.com/kovrichard/portable-agent-layer/commit/584c68ecc9ac56cd13aa1841ad6f05de874ccb1c))
* **ledger:** parse correct payload for copilot ([a93bea3](https://github.com/kovrichard/portable-agent-layer/commit/a93bea359c320c5c8f928d86577d5963b5f1ab04))
* **ledger:** stamp an undeclared runtime as unknown instead of claude ([9781ae7](https://github.com/kovrichard/portable-agent-layer/commit/9781ae716fcc26997c0154524176dfb7299a1afb))
* **skills:** quote argument hints that YAML was reading as lists ([e8c0ab4](https://github.com/kovrichard/portable-agent-layer/commit/e8c0ab41d33f6259a9d91466a3d8da6127f7c471))


### Features

* **klint:** budget explanatory comments, warning for now ([e0727f6](https://github.com/kovrichard/portable-agent-layer/commit/e0727f6d713e902afc1e52fb9b934d8436dbb27b))
* **ledger:** keep sensitive-path contents out of the record ([dd70db1](https://github.com/kovrichard/portable-agent-layer/commit/dd70db1da31d4f4ca2f63a45ca05de0807ec5751))
* **ledger:** record applied edits on Codex, and unblock its hooks config ([0f5aa35](https://github.com/kovrichard/portable-agent-layer/commit/0f5aa3574f7e6fefbd9bb0522cc60bec8cddf0c6)), closes [#18391](https://github.com/kovrichard/portable-agent-layer/issues/18391)
* **ledger:** record applied edits on opencode ([11e9fe9](https://github.com/kovrichard/portable-agent-layer/commit/11e9fe93f187aaa9f73fb0c602596fd7786b70ba))
* **ledger:** record Cursor edits, splitting denial from failure ([edbd951](https://github.com/kovrichard/portable-agent-layer/commit/edbd9516a5bfb02565c77470d81927067c8129b1))
* **ledger:** record edits on Copilot, and fix the args its hooks never saw ([e5f2924](https://github.com/kovrichard/portable-agent-layer/commit/e5f292414b75a7d9380611905673f6457c0d5d2a))

# [0.67.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.66.1...v0.67.0) (2026-09-04)


### Bug Fixes

* **targets:** drop per-item uninstall narration under the test runner ([b2b1d9b](https://github.com/kovrichard/portable-agent-layer/commit/b2b1d9bdec841593bb0d40952f20985152bb0947))


### Features

* **gates:** name the files check-write rewrote ([aad4eff](https://github.com/kovrichard/portable-agent-layer/commit/aad4eff1cf37008d5b7543d5d2b8b2907fd78357))
* **ledger:** record Edit and Write actions with both sides of the change ([9c0256e](https://github.com/kovrichard/portable-agent-layer/commit/9c0256eafe1f81be55d13fa745e4a262b013c000))
* **ledger:** record failed and denied edits, and keep the two apart ([3bda57f](https://github.com/kovrichard/portable-agent-layer/commit/3bda57f008c0334cbf0c8ede1e8994df20893e95))
* **ledger:** record what an edit changed by pairing a pre-tool snapshot with its result ([6c8fdac](https://github.com/kovrichard/portable-agent-layer/commit/6c8fdac9f531005dafd3a5d5b4bb12783a6dced2))
* **ledger:** store the change itself instead of both whole files ([b6d8050](https://github.com/kovrichard/portable-agent-layer/commit/b6d8050572b1e594259d660655fc0782d591c196))

## [0.66.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.66.0...v0.66.1) (2026-09-04)


### Bug Fixes

* **actor:** derive the label on read instead of seeding it at install ([899df90](https://github.com/kovrichard/portable-agent-layer/commit/899df90f4c6865674548d06ec5ea8d346328f45f))
* **emit:** judge no-silent-write per function and fix two silent writers ([ec8183b](https://github.com/kovrichard/portable-agent-layer/commit/ec8183b691802ea455f4616eb9ed34417dc743a6))

# [0.66.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.65.0...v0.66.0) (2026-09-04)


### Features

* **actor:** actor identity distinct from machine identity ([aa61d07](https://github.com/kovrichard/portable-agent-layer/commit/aa61d070a884ae39c96085d4f19054d32dafd8c8))
* **cli:** seed the actor label at install and expose identity renaming ([a761a0a](https://github.com/kovrichard/portable-agent-layer/commit/a761a0a24fbc15841692b978d71799e5d529269a))
* **emit:** receipts for state-changing tools, enforced by klint ([3fa3ad3](https://github.com/kovrichard/portable-agent-layer/commit/3fa3ad392e61cb0d83056d9a71f27df6a64881d3))

# [0.65.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.64.0...v0.65.0) (2026-09-02)


### Bug Fixes

* **attribution:** keep the claude.ai session link out of commits ([71cf4e3](https://github.com/kovrichard/portable-agent-layer/commit/71cf4e344e4f297c9550a460118eb20eea84f5b5))
* **cli:** merge on import instead of overwriting the receiving home ([61c13ae](https://github.com/kovrichard/portable-agent-layer/commit/61c13ae23fef273b69e62c1571f675a57f431a6b))
* enhance Claude inference handling to support system prompts via file path ([cad6545](https://github.com/kovrichard/portable-agent-layer/commit/cad6545f43a9d3bb6060d8cd8fb52de6b0b11e17))
* **generate-pdf:** windows path issue ([aa25768](https://github.com/kovrichard/portable-agent-layer/commit/aa2576866575fd6033bf9061c66f814ea88ed420))
* **hooks:** claim a pending failure inside the state directory ([f96844a](https://github.com/kovrichard/portable-agent-layer/commit/f96844a75cd02b5362c5925419d8e71d89636b6a))
* make tests cross platform ([63d2128](https://github.com/kovrichard/portable-agent-layer/commit/63d21280230eb5a3efad693dd6e630df343dca25))
* **projects:** update skill triggers ([2b5e386](https://github.com/kovrichard/portable-agent-layer/commit/2b5e3862b4d2614e6e6ab2253d7ea3274bb62c5f))
* rebuild folders for every test ([4dabac6](https://github.com/kovrichard/portable-agent-layer/commit/4dabac68bf01ae0b414a20ec2277cc37e9f2607d))
* remove obsolete node error from skills ([b03679d](https://github.com/kovrichard/portable-agent-layer/commit/b03679dc402e953e3e0c71113fcdcb360b929379))
* replace inline JSON schema string with schemaInstruction function ([45c9cff](https://github.com/kovrichard/portable-agent-layer/commit/45c9cff43377522edd2b48c441efa13b9fcfe70d))
* **test:** locate the quarantined copy with a portable directory walk ([2af322d](https://github.com/kovrichard/portable-agent-layer/commit/2af322d16ebd5f92aa1c7a610fe3702a468dcf89))
* update CLI argument handling to send prompts via stdin for both copilot and cursor agents ([191672a](https://github.com/kovrichard/portable-agent-layer/commit/191672a4c8343fc93fde57e19dec8f6218c7799c))
* update inference CLI prompt handling to use stdin instead of argv ([a3a1641](https://github.com/kovrichard/portable-agent-layer/commit/a3a16411943bbef380fe0f2fad415db23315c695))
* use dynamic paths ([b3a8732](https://github.com/kovrichard/portable-agent-layer/commit/b3a873228027d631c08ca2b06800d077792f8d8f))


### Features

* **algorithm-reflect:** stamp cwd anchor and machine id on every reflection ([a3aac1a](https://github.com/kovrichard/portable-agent-layer/commit/a3aac1a93dd3f7b3a8cb1dcb01bd07c8fbb82182))
* **anchor:** resolve project-relative paths instead of raw absolute ones ([b3c50da](https://github.com/kovrichard/portable-agent-layer/commit/b3c50da147cf99b8bfcd64071b0db49616f47be9))
* **bindings:** add auditBindings and describeBindingIssue functions for project binding health checks ([b93df23](https://github.com/kovrichard/portable-agent-layer/commit/b93df2314b427faa200050e8e2cd1d3b09ed734d))
* **bindings:** add seeding functionality for project paths and enforce test sandboxing ([3bea461](https://github.com/kovrichard/portable-agent-layer/commit/3bea461bfc8ff855fd2017cd7cb128bab255f78b))
* **bindings:** enhance project path resolution and enforce sandboxing during tests ([9e63fc7](https://github.com/kovrichard/portable-agent-layer/commit/9e63fc784b4cbf6a13112c70e7adb9a62bd5d703))
* **bindings:** implement bindings management for project paths ([5f25195](https://github.com/kovrichard/portable-agent-layer/commit/5f2519541092c37511209c375e98d621d1019ba9))
* **machine:** give each install a stable identity that records can reference ([e76755e](https://github.com/kovrichard/portable-agent-layer/commit/e76755eae545c7d259f83c641d00ffa4759bd9ca))
* **migrate:** implement v4 migration to move project paths from records to machine-local bindings; add backup functionality for bindings ([6c21685](https://github.com/kovrichard/portable-agent-layer/commit/6c2168506b08de05cd36db5d880fd8a8367cc904))
* **project:** add edit-isc to rewrite an ISC in place ([e08a587](https://github.com/kovrichard/portable-agent-layer/commit/e08a587a7c4dcfa6e5e18ab25034f4e73d637c99))
* **project:** add retire-isc for criteria that stopped being valid ([cabb17e](https://github.com/kovrichard/portable-agent-layer/commit/cabb17e2177656b508825080c75e2651f2915886))
* **projects:** refine project path handling and improve binding logic for local resolution ([991cb5e](https://github.com/kovrichard/portable-agent-layer/commit/991cb5e1582daa8e83c9a4c3bfed3a60455e46d4))
* **relationship:** anchor the session comment's cwd stamp ([15bf423](https://github.com/kovrichard/portable-agent-layer/commit/15bf42383956644ae08dc42e94438154984eee8d))
* **remote:** introduce remote detection and normalization for project identity; enhance project binding suggestions ([b421759](https://github.com/kovrichard/portable-agent-layer/commit/b4217593e2d5702233f234572ce7318b88af9fb6))
* **signals:** stamp every signal with its emitting machine's id ([fd3d1cc](https://github.com/kovrichard/portable-agent-layer/commit/fd3d1cc5f5aaa84cde4e390e896f46ddd87f76fd))
* **thread:** stamp cwd anchor and machine id on every thread ([15f84f0](https://github.com/kovrichard/portable-agent-layer/commit/15f84f0dec57b20ac4282498362e1ca3e456565e))


### Performance Improvements

* **hooks:** skip the session-end gates on a clean worktree ([4c2e7b5](https://github.com/kovrichard/portable-agent-layer/commit/4c2e7b5e558c05b2a80f2a3c5803e71dc95d2956))

# [0.64.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.63.3...v0.64.0) (2026-09-02)


### Bug Fixes

* **skill management:** enhance skill entry handling and prune stale links ([c904e4c](https://github.com/kovrichard/portable-agent-layer/commit/c904e4ca347d4a09fb9b128f26f410b76e55ba70))
* update deep research skill triggers ([65d0bc3](https://github.com/kovrichard/portable-agent-layer/commit/65d0bc30ddc3fec055604285df06d5009e95648e))


### Features

* **cli:** add skill doctor --all to lint every installed skill ([501fcaa](https://github.com/kovrichard/portable-agent-layer/commit/501fcaa611bd06aab47c58185f18d3b04caad8e8))
* **skill-doctor:** require the name and its spaced form as the first triggers ([0b1be80](https://github.com/kovrichard/portable-agent-layer/commit/0b1be809e9020142996d8d2d97677f56f0bf1e54))
* **skill-doctor:** warn when a skill declares no metadata.triggers ([a2fe168](https://github.com/kovrichard/portable-agent-layer/commit/a2fe168cf20f9d413c1913e7723e54b0ef2335b7))
* **skills:** add license and source ([ee501ba](https://github.com/kovrichard/portable-agent-layer/commit/ee501ba9a2abcabfdd3c04e1c67ea1e223f12d6e))
* **skills:** clarify delegation requirements and execution contract for authoring and research skills ([a74443c](https://github.com/kovrichard/portable-agent-layer/commit/a74443c408d761efee3b96602d820e41f3d7c547))
* **skills:** declare trigger phrases and surface matching skills at prompt time ([7d65e33](https://github.com/kovrichard/portable-agent-layer/commit/7d65e33c8a4b4cdabc05f8089227cd5dfcf65514))
* **skills:** enforce delegation and execution guidelines for authoring and research skills ([441d521](https://github.com/kovrichard/portable-agent-layer/commit/441d521fb0a70bfa60abe0f30e7a2efb1f0210ae))
* **skills:** enhance skill metadata and README documentation ([18f0b93](https://github.com/kovrichard/portable-agent-layer/commit/18f0b9388b5861ecbd5e9100815a1e5d887b8c9a))

## [0.63.3](https://github.com/kovrichard/portable-agent-layer/compare/v0.63.2...v0.63.3) (2026-08-16)


### Bug Fixes

* **hooks:** replace unenforceable retrieval timeout with measured budget ([9d67f16](https://github.com/kovrichard/portable-agent-layer/commit/9d67f160cdb8db1b557dc71c45d695d178443333))

## [0.63.2](https://github.com/kovrichard/portable-agent-layer/compare/v0.63.1...v0.63.2) (2026-08-06)


### Bug Fixes

* **vscode:** make transcript and hooks work ([e0cc666](https://github.com/kovrichard/portable-agent-layer/commit/e0cc666c7a1d5ea6cb019a990bbc007cf53a29a5))

## [0.63.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.63.0...v0.63.1) (2026-08-05)


### Bug Fixes

* **copilot:** install correct hooks, clean up on uninstall ([10a65fc](https://github.com/kovrichard/portable-agent-layer/commit/10a65fc1738d0c93a68639e596bf6a38e683b4fb))

# [0.63.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.62.2...v0.63.0) (2026-07-28)


### Features

* enhance rate limit tracking in statusline scripts ([b66ec1d](https://github.com/kovrichard/portable-agent-layer/commit/b66ec1d41952424007898c188e770a6cd3aa8186))

## [0.62.2](https://github.com/kovrichard/portable-agent-layer/compare/v0.62.1...v0.62.2) (2026-07-28)


### Bug Fixes

* update playwright skill tools to use compiled .mjs files ([77f35cc](https://github.com/kovrichard/portable-agent-layer/commit/77f35cc3730fd557f896e0f1339462e35082ddc5))

## [0.62.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.62.0...v0.62.1) (2026-07-25)


### Bug Fixes

* **pricing:** enhance model pricing structure and introduce cost calculation functions ([9ead5b6](https://github.com/kovrichard/portable-agent-layer/commit/9ead5b64418b906a072c34f27a013037e88323bb))

# [0.62.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.61.4...v0.62.0) (2026-07-21)


### Bug Fixes

* **projects:** make isc payload on resume leaner ([dbddd27](https://github.com/kovrichard/portable-agent-layer/commit/dbddd27eabbb1cbc896fbf2bf11368d1e3b4a51c))


### Features

* add pal-settings schema ([16459a2](https://github.com/kovrichard/portable-agent-layer/commit/16459a2a118daa9178262f2eef4e94401eeb0ef0))
* **rtk:** add installation hints for rtk based on platform ([3028c59](https://github.com/kovrichard/portable-agent-layer/commit/3028c59d67c9c4096ea2e2ebf1b38314573df772))
* **rtk:** add RtkWrap hook for Bash command output compression and integrate into agent commands ([370a382](https://github.com/kovrichard/portable-agent-layer/commit/370a3823913d33b99df1514367d6861581ef42cd))
* **rtk:** show gain in pal cli usage if installed ([0307ddf](https://github.com/kovrichard/portable-agent-layer/commit/0307ddf5d6977fae625280df63929f9088cab4b6))
* **steering:** add planning, testing, committing, secrets tags ([90e1080](https://github.com/kovrichard/portable-agent-layer/commit/90e108066b67f24eb25b191950dd597c792a078c))
* **steering:** implement contextual steering for prompt classification and reminders ([a93ca24](https://github.com/kovrichard/portable-agent-layer/commit/a93ca245b06dea0405961d4099ca183d742d0dff))
* **steering:** user-configurable rules via pal-settings.json ([f19e43e](https://github.com/kovrichard/portable-agent-layer/commit/f19e43e19e0081b6ad6cb6119b1a2196ad7326ca))

## [0.61.4](https://github.com/kovrichard/portable-agent-layer/compare/v0.61.3...v0.61.4) (2026-07-21)


### Bug Fixes

* **claude:** remove obsolete permissions ([b880b42](https://github.com/kovrichard/portable-agent-layer/commit/b880b42e8bd4145139f1158f9513a01040eec013))
* **inference:** raise timeouts to 90 seconds ([2b15fa9](https://github.com/kovrichard/portable-agent-layer/commit/2b15fa9c8056d77a27c6bea4af4cdf90f493231e))
* **opinion:** align documented confidence figures with implementation ([7770474](https://github.com/kovrichard/portable-agent-layer/commit/7770474954adecb736e5298d2c06a7715bcda0e7))
* **opinions:** match short keyword queries with containment scoring ([a84157e](https://github.com/kovrichard/portable-agent-layer/commit/a84157e4cf7f5facbb5803203154b16c3939eecb))
* **opinions:** return best-scoring match not first above threshold ([b756ae2](https://github.com/kovrichard/portable-agent-layer/commit/b756ae2e35e721a054a08078c3adbbc0e6006989))
* **update-check:** update logic to ignore local unpushed commits in repo mode ([9248552](https://github.com/kovrichard/portable-agent-layer/commit/9248552f67f254986294ebfcc6e7d808f48d167b))

## [0.61.3](https://github.com/kovrichard/portable-agent-layer/compare/v0.61.2...v0.61.3) (2026-07-19)


### Bug Fixes

* **projects:** clean up empty archived headers ([d8994c6](https://github.com/kovrichard/portable-agent-layer/commit/d8994c6508d6c05fb51a3d9c33b53d05f3f343f9))

## [0.61.2](https://github.com/kovrichard/portable-agent-layer/compare/v0.61.1...v0.61.2) (2026-07-19)


### Bug Fixes

* **projects:** move ISCs to changelog on completing them ([c8a3fa7](https://github.com/kovrichard/portable-agent-layer/commit/c8a3fa7feb62ae4e20b557f5772c652d0703f94e))

## [0.61.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.61.0...v0.61.1) (2026-07-19)


### Bug Fixes

* **projects:** load only open ISCs, add flags for closed and all ([2f03baa](https://github.com/kovrichard/portable-agent-layer/commit/2f03baa3e06ac1e08c83e9bc0956b0c520cdc0d4))

# [0.61.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.60.1...v0.61.0) (2026-07-09)


### Features

* **skills:** add distributable humanize skill ([b8bc673](https://github.com/kovrichard/portable-agent-layer/commit/b8bc673be3f70f523a895c2f69993344125c694d))

## [0.60.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.60.0...v0.60.1) (2026-07-07)


### Bug Fixes

* **models:** add new claude models to pricing calculator ([b24d7d7](https://github.com/kovrichard/portable-agent-layer/commit/b24d7d791f6c10f2368bf2e417b42987d801fc64))
* **update:** clear update cache on update ([8e26447](https://github.com/kovrichard/portable-agent-layer/commit/8e2644707ba125706a4a7ac3b33cb27136d12e0b))

# [0.60.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.59.0...v0.60.0) (2026-07-05)


### Bug Fixes

* **last-exchange:** enhance handoff logic to prevent overwriting fresh deliberate notes ([fe8c717](https://github.com/kovrichard/portable-agent-layer/commit/fe8c71791b7787357699358066e9e8d2d7733aff))


### Features

* **export:** include user-authored skills and subagents in export process ([7443bca](https://github.com/kovrichard/portable-agent-layer/commit/7443bcad6a7c1d94d18e90fedd1f1a5d96466abf))
* **subagent:** introduce creator skill ([f163d7a](https://github.com/kovrichard/portable-agent-layer/commit/f163d7a8549c27c4a03c4179bdee57b462cbe11d))

# [0.59.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.58.0...v0.59.0) (2026-07-04)


### Features

* **create-skill:** add note about self-contained skills ([134596e](https://github.com/kovrichard/portable-agent-layer/commit/134596e9d912fe904a685d02868b7e3962862170))
* **skill-doctor:** implement detection of machine-specific absolute paths in skill files ([a900fac](https://github.com/kovrichard/portable-agent-layer/commit/a900facea69135d02e3295a70771003e4dccff70))

# [0.58.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.57.1...v0.58.0) (2026-07-04)


### Features

* **skills:** add skill authoring capabilities and guide ([499709f](https://github.com/kovrichard/portable-agent-layer/commit/499709f9e8a53cdf9a68b68b68a3fa61f45b2d3b))

## [0.57.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.57.0...v0.57.1) (2026-07-02)


### Bug Fixes

* **statusline:** make windows work ([d836bd1](https://github.com/kovrichard/portable-agent-layer/commit/d836bd1994b3d2bc7f718c5d748075f97b408d8b))

# [0.57.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.56.0...v0.57.0) (2026-07-01)


### Features

* introduce blast radius check after grounding ([53e6dc0](https://github.com/kovrichard/portable-agent-layer/commit/53e6dc0f3f202c14f2f0aac91e7db370c79dc7e3))

# [0.56.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.55.2...v0.56.0) (2026-06-30)


### Features

* **skills:** enhance create-pdf with customizable margins and header/footer templates ([bd483f7](https://github.com/kovrichard/portable-agent-layer/commit/bd483f7705bb7a0dd45f7c3ce0fb21fa3a1e1345))

## [0.55.2](https://github.com/kovrichard/portable-agent-layer/compare/v0.55.1...v0.55.2) (2026-06-23)


### Bug Fixes

* **skills:** allow writing personal skills in .pal ([dfbdbed](https://github.com/kovrichard/portable-agent-layer/commit/dfbdbed78797d890efa6c33e176cc60a8b20852d))

## [0.55.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.55.0...v0.55.1) (2026-06-17)


### Bug Fixes

* **isc:** introduce ticket emoji ([9aeadfc](https://github.com/kovrichard/portable-agent-layer/commit/9aeadfc974b1c910f6af94db6d927f32b20c8f27))

# [0.55.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.54.3...v0.55.0) (2026-06-13)


### Bug Fixes

* **skill-doctor:** improve link depth checking and handle Windows-style paths ([1e9bf76](https://github.com/kovrichard/portable-agent-layer/commit/1e9bf7604898242a7210a64acde0ac9c093d7d50))
* **skill-doctor:** warn when skill description is not wrapped with double quotes ([bd81b90](https://github.com/kovrichard/portable-agent-layer/commit/bd81b90bb97c2149214f6267014eef5b5fc36813))
* **skills:** use quotes around descriptions ([c31fe21](https://github.com/kovrichard/portable-agent-layer/commit/c31fe219f428b0d404a97108f3b86e0ffce29f72))


### Features

* **attribution:** add optional git co-author attribution prompt ([bdb21dd](https://github.com/kovrichard/portable-agent-layer/commit/bdb21ddbb27d7e99c2c7bd8a86b5c9f5ff82567a))

## [0.54.3](https://github.com/kovrichard/portable-agent-layer/compare/v0.54.2...v0.54.3) (2026-06-13)


### Bug Fixes

* **status-line:** respect claude's compact window env var ([20b5a88](https://github.com/kovrichard/portable-agent-layer/commit/20b5a882f38af2d29024c7d169d7b47a78e66d3c))

## [0.54.2](https://github.com/kovrichard/portable-agent-layer/compare/v0.54.1...v0.54.2) (2026-06-09)


### Bug Fixes

* **steering-rules:** add code not comments rule ([2bb94b4](https://github.com/kovrichard/portable-agent-layer/commit/2bb94b4b548a63b5c550ebcf9505040d9f5ca96a))

## [0.54.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.54.0...v0.54.1) (2026-06-09)


### Bug Fixes

* **projects:** rename check-isc to complete-isc, introduce reopen-isc ([1dc69b7](https://github.com/kovrichard/portable-agent-layer/commit/1dc69b733a3f1df6d43b6713d08dbc5383f433b6))

# [0.54.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.53.0...v0.54.0) (2026-06-04)


### Bug Fixes

* adjust tests ([6260281](https://github.com/kovrichard/portable-agent-layer/commit/6260281765d888d78792c3ad1411378d3f53b0f9))
* **cursor:** clean up old hook formats on install ([3f5e0f9](https://github.com/kovrichard/portable-agent-layer/commit/3f5e0f9024979e91695053a37acb6a2acc8bfab7))
* **install:** detect repo mode simpler ([a2f0d58](https://github.com/kovrichard/portable-agent-layer/commit/a2f0d5890bf657ce50e99a778e31ef1298b8aecd))


### Features

* **algorithm:** update verify gate ([e03c104](https://github.com/kovrichard/portable-agent-layer/commit/e03c104d61a46bcadfa3f7b1516b801050ea8229))

# [0.53.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.52.0...v0.53.0) (2026-06-04)


### Features

* **analyze-reflect:** add new skills for learning analysis and relationship reflection ([dd647d8](https://github.com/kovrichard/portable-agent-layer/commit/dd647d8d41e42503cafbea28909541d280a982bb))
* **analyze:** integrate analyze tool into CLI and update documentation ([1392d95](https://github.com/kovrichard/portable-agent-layer/commit/1392d95a71142adc117395ea439bdb9fe11a2852))
* **eval:** add failure-principle extraction evaluation with assertions and test cases ([4f7fa15](https://github.com/kovrichard/portable-agent-layer/commit/4f7fa1556ab289c3a95562d155c4bce52ca0bfd6))
* **eval:** add sentiment evaluation tool with prompt configurations and logging support ([10d6eb7](https://github.com/kovrichard/portable-agent-layer/commit/10d6eb76a83a1c1428f11279858c28d7da297c0a))
* **eval:** enhance failure-principle extraction with new prompts and update evaluation logic ([6407c13](https://github.com/kovrichard/portable-agent-layer/commit/6407c1371f77d673964be1358a671d10987c7a39))
* **eval:** introduce eval-prompt skill for evaluating PAL inference prompts ([fc0f41e](https://github.com/kovrichard/portable-agent-layer/commit/fc0f41eba59a8c724a0ba30e2b0f1d4697d59099))
* **pdf:** add PDF reading tool and fallback mechanism for text extraction ([cb3ff8a](https://github.com/kovrichard/portable-agent-layer/commit/cb3ff8ac973163a3777b0dfa4bccf4bc0725d313))

# [0.52.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.51.2...v0.52.0) (2026-06-04)


### Bug Fixes

* **projects:** do not load all ISCs automatically, only on resume ([9df63f0](https://github.com/kovrichard/portable-agent-layer/commit/9df63f014cc2df1bbcfe218489d6e64fe91a8a93))
* **statusline:** change emdash to dash ([8ee23b4](https://github.com/kovrichard/portable-agent-layer/commit/8ee23b4984e7741dfb6fac9786bc273c8eeb7721))
* **synthesis:** remove dead code ([78c8b78](https://github.com/kovrichard/portable-agent-layer/commit/78c8b7899a0df79c8190c48f182bbb4891b3e448))


### Features

* **hooks:** enhance command normalization and add tests for hook path migration ([d86b28f](https://github.com/kovrichard/portable-agent-layer/commit/d86b28f5c94db75e30280765cf75df1e233d9eae))
* **logging:** add prompt snapshot logging and update retrieval injection function ([fa6bb93](https://github.com/kovrichard/portable-agent-layer/commit/fa6bb93f3eeec372ae62fd78502ac1fea3ccbe82))

## [0.51.2](https://github.com/kovrichard/portable-agent-layer/compare/v0.51.1...v0.51.2) (2026-06-03)


### Bug Fixes

* **cli:** enhance export and import functionality to support directory arguments ([536a2bc](https://github.com/kovrichard/portable-agent-layer/commit/536a2bc03782711466579d695de87b10a5941c22))
* **debug:** add verbose logging functionality to CLI ([89d63db](https://github.com/kovrichard/portable-agent-layer/commit/89d63db0c5b5b05e5f12e3bedf720b9e1e78d4b8))
* **logging:** enhance CLI with detailed debug logging for export and import operations ([bd7500d](https://github.com/kovrichard/portable-agent-layer/commit/bd7500da3437af7edb79665139e5c3de9ef799ad))

## [0.51.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.51.0...v0.51.1) (2026-06-02)


### Bug Fixes

* **doctor:** check hooks correctly ([064b5a4](https://github.com/kovrichard/portable-agent-layer/commit/064b5a489454faaaa1bc94d583096598755d2c7f))
* **status:** show for 30 minutes ([1035c74](https://github.com/kovrichard/portable-agent-layer/commit/1035c743639a7fcf4becfda64211397bc55aefcb))

# [0.51.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.50.0...v0.51.0) (2026-06-01)


### Features

* add famous quotes ([bcf52d7](https://github.com/kovrichard/portable-agent-layer/commit/bcf52d7b0c66d1850c8df1485d652fefd0dddcd5))
* **status:** add more quotes ([997ada2](https://github.com/kovrichard/portable-agent-layer/commit/997ada2fedc06ce52d34081a3911d6cd8a5c3557))
* **status:** show quotes more randomly ([c2b5f01](https://github.com/kovrichard/portable-agent-layer/commit/c2b5f01c5729459a87adf57d08e90fab0b733dea))

# [0.50.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.49.0...v0.50.0) (2026-06-01)


### Features

* **codex:** add and manage Codex TUI status line configuration ([fa2a143](https://github.com/kovrichard/portable-agent-layer/commit/fa2a143b8a02e40e06a601beb474ca3d971f2024))
* **cursor:** enhance statusline integration with CLI configuration and script management ([28e3e2d](https://github.com/kovrichard/portable-agent-layer/commit/28e3e2d99df51b3cb06a60a3916a0622c3500be4))

# [0.49.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.48.0...v0.49.0) (2026-06-01)


### Features

* **status:** add status line ([3f1cd70](https://github.com/kovrichard/portable-agent-layer/commit/3f1cd70fe3ca0053d41415cd688e86a49b48e8da))
* **status:** update mac/linux status line ([ba0ad9c](https://github.com/kovrichard/portable-agent-layer/commit/ba0ad9c7c7254b610c17d5960ba6a359a13ef6b1))

# [0.48.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.47.0...v0.48.0) (2026-05-31)


### Features

* **algorithm-reflection:** enhance algorithm reflection with task-specific scope ([fb2d7ec](https://github.com/kovrichard/portable-agent-layer/commit/fb2d7ec3005bcd8fb3e69545d35b4f519b2e86e2))
* **algorithm-synthesis:** add grounding verification and synthesis tool for algorithm reflections ([7bc245b](https://github.com/kovrichard/portable-agent-layer/commit/7bc245b71f9ba0dca637371253d3438eb2709726))
* **algorithm-update:** introduce algorithm-update skill and review nudge system ([da306e9](https://github.com/kovrichard/portable-agent-layer/commit/da306e945d00b5ea3eca4444e5ecc277c1a2f24e))
* **failure-ranking:** implement ranking system for failure lessons based on project relevance ([d08cc64](https://github.com/kovrichard/portable-agent-layer/commit/d08cc64960be8e2299869588c542b3a731a8e584))
* **reflections:** feed reflections into context ([426f17e](https://github.com/kovrichard/portable-agent-layer/commit/426f17ea13dd03f9dc6e27920e004228266a95cc))
* **skills:** add skill doctor command to evaluate skills against authoring best practices ([aa4276e](https://github.com/kovrichard/portable-agent-layer/commit/aa4276ed79513e1278f3857174dd08a8f80a7074))

# [0.47.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.46.0...v0.47.0) (2026-05-30)


### Features

* **skills:** separate author and distributed create skill ([6decef1](https://github.com/kovrichard/portable-agent-layer/commit/6decef14aae256d214ef9894ef75682b2ab8b8f9))

# [0.46.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.45.2...v0.46.0) (2026-05-30)


### Features

* **skills:** add playwright skill ([c44117c](https://github.com/kovrichard/portable-agent-layer/commit/c44117ce38599bdc7133735621da337fca4dece9))

## [0.45.2](https://github.com/kovrichard/portable-agent-layer/compare/v0.45.1...v0.45.2) (2026-05-30)


### Bug Fixes

* **claude:** enable running lsof ([7f6445b](https://github.com/kovrichard/portable-agent-layer/commit/7f6445bff516ee4f08adbd09c7960f653e256dcd))

## [0.45.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.45.0...v0.45.1) (2026-05-29)


### Bug Fixes

* **self-model:** write self model detached ([c2b1cd3](https://github.com/kovrichard/portable-agent-layer/commit/c2b1cd34e07b9be938363c7fc776a13449d16998))
* **wisdom:** do not auto-graduate failure patterns ([52b8dc8](https://github.com/kovrichard/portable-agent-layer/commit/52b8dc8457d58e0344e78ae1757d8ee27ff04590))

# [0.45.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.44.0...v0.45.0) (2026-05-29)


### Features

* add frontend design skill ([09b39cc](https://github.com/kovrichard/portable-agent-layer/commit/09b39ccb092ec138ab475ba297da10a1836dd3b2))

# [0.44.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.43.1...v0.44.0) (2026-05-26)


### Features

* update klint version ([90f9105](https://github.com/kovrichard/portable-agent-layer/commit/90f91055fad03669039186262f13e7993b4b384e))

## [0.43.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.43.0...v0.43.1) (2026-05-25)


### Bug Fixes

* **hooks:** enhance blockResponse for Codex PreToolUse to include permissionDecisionReason ([4bf17dd](https://github.com/kovrichard/portable-agent-layer/commit/4bf17dd8841aacc00209fe1ec84b9606fbc5ffe8))

# [0.43.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.42.0...v0.43.0) (2026-05-25)


### Bug Fixes

* **claude-md:** improve symlink handling to repair stale targets and add corresponding test ([7abf1b5](https://github.com/kovrichard/portable-agent-layer/commit/7abf1b5403b19faaa27d881d6bc16cb224339de2))
* **dependencies:** add missing pdf-lib ([97d0a76](https://github.com/kovrichard/portable-agent-layer/commit/97d0a76b9396c14dfec20b199cdc841225538d74))
* **hooks:** update run-hook to write error output to stderr for codex integration ([cda6835](https://github.com/kovrichard/portable-agent-layer/commit/cda68351f08865aff03437c503c01b1a31e0cb4a))


### Features

* **claude:** allowlist own consulting-report tool ([27f9854](https://github.com/kovrichard/portable-agent-layer/commit/27f98546ce436c38cb5ca018c477838db23900d7))
* **codex:** add managed rules for PAL workflow and integrate into installation process ([6a8b98d](https://github.com/kovrichard/portable-agent-layer/commit/6a8b98d34e0608c05b87926fa02170094ea22e87))
* **consulting-report:** add new and update existing components ([518f3cc](https://github.com/kovrichard/portable-agent-layer/commit/518f3cc7d1792127ec92f26bddc6996205753a56))
* **consulting-report:** add process-guide shapes and enhance PDF generation with logo support ([d0598b7](https://github.com/kovrichard/portable-agent-layer/commit/d0598b7a87c8578cc6eb54f6fba28bf96646af84))
* **hooks:** enhance jscpd and run-hook for codex integration ([de13795](https://github.com/kovrichard/portable-agent-layer/commit/de137958ae4891bb990f2547e6a8f60c6c95937d))

# [0.42.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.41.1...v0.42.0) (2026-05-22)


### Bug Fixes

* **knowledge:** add reverse adjacency for directed edge traversal in knowledge graph ([8139e64](https://github.com/kovrichard/portable-agent-layer/commit/8139e64a58e1d100357cadbe34d04810f8c61f20))
* **knowledge:** implement body filtering for search scoring to exclude PAL markup ([aa5aeea](https://github.com/kovrichard/portable-agent-layer/commit/aa5aeeaf36dd9a2811fc46568a72422f3862660b))
* **knowledge:** split industry to different tags if possible ([42c9ce5](https://github.com/kovrichard/portable-agent-layer/commit/42c9ce5a18d4668721e974c607e3d0f27d06d1cc))
* **package:** add .husky/install.mjs to package files to fix package mode install warnings ([3d063e3](https://github.com/kovrichard/portable-agent-layer/commit/3d063e3f26796bfb4f6fb81c79b10cd1be6130a8))


### Features

* **entities:** introduce new skill for entity detection and management ([06bb897](https://github.com/kovrichard/portable-agent-layer/commit/06bb8972748fec9dabdba20a0b77a997985efb97))
* **extract-entities:** introduce cli in skill ([96b7e59](https://github.com/kovrichard/portable-agent-layer/commit/96b7e59f4e833decf71f743fa2a9f2d8da32352a))
* **knowledge:** add CLI command for knowledge management ([67383be](https://github.com/kovrichard/portable-agent-layer/commit/67383be56bba8d9d3c4beec2eb94d55cb7879030))
* **knowledge:** add function to find existing company by title and update linking logic ([f10c828](https://github.com/kovrichard/portable-agent-layer/commit/f10c828ae81b896605449b045e00ed9babfdb022))
* **knowledge:** add ingest command for bulk entity input from JSON ([a6a7999](https://github.com/kovrichard/portable-agent-layer/commit/a6a7999e257198b863a10cd60af93dfe65a2279e))
* **knowledge:** add knowledge management functionality with entity serialization and validation ([7bc4577](https://github.com/kovrichard/portable-agent-layer/commit/7bc4577f18cd1d0fd1e72ab8acefacec16b836f6))
* **knowledge:** enhance entity ingestion process with detailed logging and rich field preservation ([ef5b742](https://github.com/kovrichard/portable-agent-layer/commit/ef5b742e2abee4d2f311e7ed6e8448cb3bd87b27))
* **knowledge:** implement knowledge graph functionality with node and edge management ([93acc31](https://github.com/kovrichard/portable-agent-layer/commit/93acc312c384470e41ea94b8557d894d8d868b67))
* **migrate:** implement migration from legacy entity-index.json to knowledge markdown files ([86c3c13](https://github.com/kovrichard/portable-agent-layer/commit/86c3c136de1da4455108a642aa3e935d35b7b7f0))

## [0.41.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.41.0...v0.41.1) (2026-05-19)


### Bug Fixes

* add windowsHide option to subprocesses for improved background process handling ([8e49b9b](https://github.com/kovrichard/portable-agent-layer/commit/8e49b9b168ecb1d27473bf25d6092db147636bd8))

# [0.41.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.40.0...v0.41.0) (2026-05-19)


### Bug Fixes

* **claude:** unset CLAUDECODE in spawned envs ([33b3e87](https://github.com/kovrichard/portable-agent-layer/commit/33b3e87c6db75c5d8b785fb44079166e6cda2952))
* **fake-bin:** resolve bun.exe path for cross-platform compatibility in command scripts ([a62a119](https://github.com/kovrichard/portable-agent-layer/commit/a62a119e1b29586da4675315a1eacb8ba81f883a))
* **hooks:** improve atomic file handling in detachFailurePrinciple to prevent race conditions ([8bb4923](https://github.com/kovrichard/portable-agent-layer/commit/8bb49236f4fbc55d3e9d7d946d00ff63cfb10da0))
* **inference:** refactor binary detection to return full paths for CLI agents ([ffecd92](https://github.com/kovrichard/portable-agent-layer/commit/ffecd920380b523d9f6b8e7c4044e1d4a5828968))
* **inference:** use a common binary checker ([b575275](https://github.com/kovrichard/portable-agent-layer/commit/b57527589cd8e6d3a13837522c99085c27dc7b69))
* **inference:** use Bun.which to be cross platform ([b6bb3f9](https://github.com/kovrichard/portable-agent-layer/commit/b6bb3f9570d0502e8f22b9f8f7cbab745db71c71))
* **notifications:** add PAL_NOTIFICATIONS_DISABLED env var to suppress desktop notifications ([da541ab](https://github.com/kovrichard/portable-agent-layer/commit/da541ab6179cdb0e592014986200cbed4744a80e))
* remove redundant test ([655d050](https://github.com/kovrichard/portable-agent-layer/commit/655d050842966336dc3cb4ef2699b486a863f07e))
* type error fixes ([9385102](https://github.com/kovrichard/portable-agent-layer/commit/93851021dfaab6aa41813253f74fe8fdff8ab150))


### Features

* add detached autoGraduate handling to improve inference performance ([abe7d1c](https://github.com/kovrichard/portable-agent-layer/commit/abe7d1ce2f87260c3a0bb8052326efb479318f78))
* **doctor:** add inference probing functionality to check agent routes ([182f80e](https://github.com/kovrichard/portable-agent-layer/commit/182f80ebfc48c087924307388b778659d3a1a4e6))
* **doctor:** add informational logging for optional API key checks ([4c2ca75](https://github.com/kovrichard/portable-agent-layer/commit/4c2ca7541017d6ee1de4c55054206d925b66d073))
* **doctor:** check inference related env vars ([a48b6cc](https://github.com/kovrichard/portable-agent-layer/commit/a48b6ccc4cadb8cacbb6480ee92aa1773c6c7517))
* **doctor:** detect unnecessary env vars ([245bb0d](https://github.com/kovrichard/portable-agent-layer/commit/245bb0da8f49aa2ce1958b14e7a913b83a6df0d6))
* **doctor:** implement install integrity checks for hook commands and opencode plugin freshness ([99d9424](https://github.com/kovrichard/portable-agent-layer/commit/99d94242b0180a312f76c5387c76827743ef0116))
* implement detached inference handling for session intelligence and failure principle ([7d79291](https://github.com/kovrichard/portable-agent-layer/commit/7d792916ae7873c51f23efe2681779b0b4b9c1f7))
* implement spawn-guard to prevent recursion in PAL inference subprocesses ([a2d0beb](https://github.com/kovrichard/portable-agent-layer/commit/a2d0beb89e7dcf163d36c2dd2e74a1c331be1ff2))
* **inference:** add Opencode support with CLI integration and enhance argument handling ([faedef1](https://github.com/kovrichard/portable-agent-layer/commit/faedef1045387d84adf55cb152a1ba04c76f9a21))
* **inference:** add sessionId to inference options and logging for better traceability ([34b24b0](https://github.com/kovrichard/portable-agent-layer/commit/34b24b085b1ed2102bae1d683aa8fe95fa027d55))
* **inference:** add support for Codex integration and enhance inference logic ([7ee7f42](https://github.com/kovrichard/portable-agent-layer/commit/7ee7f424564e22bff336b3e83eba62e2e25cd8b4))
* **inference:** add support for Cursor integration with argument handling and logging ([3274cc4](https://github.com/kovrichard/portable-agent-layer/commit/3274cc4e4287fe5fb7e9d2a5e1bd24351f332f72))
* **inference:** integrate Copilot support with enhanced argument handling ([34a832b](https://github.com/kovrichard/portable-agent-layer/commit/34a832bf9f8611c0ed4ce09359ddab4a72ebd8b3))
* **inference:** log the caller ([32e291f](https://github.com/kovrichard/portable-agent-layer/commit/32e291f01a72f7f53d59aa7ce7934c9fd4ec9fe3))
* integrate jscpd for duplicate code detection and add configuration ([58be797](https://github.com/kovrichard/portable-agent-layer/commit/58be797681a5c92204b81e8459e29fb8f08080fe))
* **logging:** enhance log rotation and health check to support multiple rotated log files ([cb0d6a1](https://github.com/kovrichard/portable-agent-layer/commit/cb0d6a1c0ca473162e5b8e940299049e4e717e50))

# [0.40.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.39.0...v0.40.0) (2026-05-17)


### Features

* install klint skill ([4a10f62](https://github.com/kovrichard/portable-agent-layer/commit/4a10f6250251b7b8b9fbde48c1f60d2edcb874ac))

# [0.39.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.38.0...v0.39.0) (2026-05-17)


### Bug Fixes

* **consulting-report:** minor visual fixes ([9c159d9](https://github.com/kovrichard/portable-agent-layer/commit/9c159d9c2d667233f71d051d4ec5c830f97fcc8b))
* **consulting-report:** start top level sections on new pages ([e07d696](https://github.com/kovrichard/portable-agent-layer/commit/e07d6961cd372219af61927b2a610791a4134296))
* **klint:** update path alias loading to support extended tsconfig and add corresponding test ([fe1d34e](https://github.com/kovrichard/portable-agent-layer/commit/fe1d34ec1bf597eb96f11196cad39b1295ea8749))


### Features

* **consulting-report:** introduce more components ([9c3e039](https://github.com/kovrichard/portable-agent-layer/commit/9c3e03908e08f3517cd1f3ed9da8b2f468cc81f7))
* **klint:** add no-skill-src-import rule to prevent imports from repo src/ directory ([40cf6ea](https://github.com/kovrichard/portable-agent-layer/commit/40cf6ea484abd39044359d7d5199de6cf7a634bb))
* **klint:** add path alias resolution for imports and corresponding tests ([fea545e](https://github.com/kovrichard/portable-agent-layer/commit/fea545e08ccc7f2eb41b9ae9dcd9bbde340f6f18))
* **klint:** add support for YAML configuration and enhance schema with architecture constraints ([b302dcb](https://github.com/kovrichard/portable-agent-layer/commit/b302dcba107e46583fea7110141b34585cf2edb6))
* **klint:** enhance architecture rules by adding target and CLI layer restrictions ([fe66639](https://github.com/kovrichard/portable-agent-layer/commit/fe666397b758b3feaa03560b51be534dcbe5d5c8))
* **klint:** implement architecture rules for imports and singleton patterns with tests ([00a9efc](https://github.com/kovrichard/portable-agent-layer/commit/00a9efc40b96109dd59954df8845270e76f52dbd))
* **klint:** introduce agent skill ([efdca4d](https://github.com/kovrichard/portable-agent-layer/commit/efdca4dd5dc994667b611283ebbb57b9b3f9589d))
* **klint:** introduce klint hook for JSON output and update command references in settings ([094f686](https://github.com/kovrichard/portable-agent-layer/commit/094f6861c1fc37a35dfdf8a0d690e6a74745387d))

# [0.38.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.37.0...v0.38.0) (2026-05-15)


### Features

* **klint:** add built-in rule name enum to config schema ([4256f60](https://github.com/kovrichard/portable-agent-layer/commit/4256f60ee95bafccaf26f449863e5cb7f3bfb7da))
* **klint:** add prefer-at rule for cleaner negative indexing with tests and schema updates ([4bd565a](https://github.com/kovrichard/portable-agent-layer/commit/4bd565a5da585b26e41d97ab736db55ccc292673))
* **klint:** add prefer-string-raw rule for sonar ([e5b8122](https://github.com/kovrichard/portable-agent-layer/commit/e5b812238166521c9393111d2dced271285678a7))
* **klint:** add Zod config schema with JSON Schema generation ([090c879](https://github.com/kovrichard/portable-agent-layer/commit/090c879a5b07832ba7413d361d39dc9ceec7268f))
* **klint:** enhance plugin system with rule implementations and update schema ([071538f](https://github.com/kovrichard/portable-agent-layer/commit/071538f0f658de294a989b76ccab05b09db10952))
* **klint:** implement no-single-char-class rule with tests and schema updates ([c0a1ebc](https://github.com/kovrichard/portable-agent-layer/commit/c0a1ebcab32d775bd483013d34512df6e99b5bf3))

# [0.37.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.36.0...v0.37.0) (2026-05-15)


### Bug Fixes

* apply flint fixes ([1391267](https://github.com/kovrichard/portable-agent-layer/commit/1391267ce1898f6989d55ed79976331ebb270c64))
* **doctor:** check codex hooks correctly ([a4b0a0d](https://github.com/kovrichard/portable-agent-layer/commit/a4b0a0d648cbeeabf7fcdb9f6ca35f3634e551bc))
* **flint:** make runner platform independent ([7e32a49](https://github.com/kovrichard/portable-agent-layer/commit/7e32a49ba9db2f5123fb6c96f52c58fbf84ebb9e))
* **presentation:** wrap description with double quotes ([a88b63a](https://github.com/kovrichard/portable-agent-layer/commit/a88b63adc4ad2e809c4cdcc36c5b71a8b8ad83ee))


### Features

* **algorithm:** enhance ISA context and ISC management with new commands for task scaffolding ([734e450](https://github.com/kovrichard/portable-agent-layer/commit/734e450df6cde03345683f58792e139d696d00d9))
* **algorithm:** handle cross-project isa management ([ad3eb0f](https://github.com/kovrichard/portable-agent-layer/commit/ad3eb0fca702b9ae857c0793d5f67802407068d5))
* **arch-check:** add architectural linting rules and integrate into CI/CD pipeline ([103084e](https://github.com/kovrichard/portable-agent-layer/commit/103084e58a30c4523abebc558f14c99473fb0f04))
* **arch-check:** add rule to detect synchronous fs calls in async functions ([0625a1c](https://github.com/kovrichard/portable-agent-layer/commit/0625a1c160805420adc9f9099229f0dc3452da43))
* **capture-failure:** add cwd parameter to captureFailure and related functions ([d4fe323](https://github.com/kovrichard/portable-agent-layer/commit/d4fe323b56c58b76d68539aa0b02af1b0c73c454))
* **codex:** enhance Codex hook commands and context handling ([82d09ee](https://github.com/kovrichard/portable-agent-layer/commit/82d09ee968c032c102f75b6a86e0c562097fc55d))
* **codex:** implement Codex hooks integration ([14d4983](https://github.com/kovrichard/portable-agent-layer/commit/14d4983bfd1d1479da212a170f0bf7a9043e2275))
* **cursor:** update hook commands to include PAL_AGENT for cursor and enhance hook context handling ([2637b96](https://github.com/kovrichard/portable-agent-layer/commit/2637b9655c724ea73190beef5f46d478c69d6e9b))
* **flint:** add custom linting rules and enhance CLI configuration options ([2dc53d4](https://github.com/kovrichard/portable-agent-layer/commit/2dc53d4059e56e86bd12bacbe4c671663163eb1c))
* **flint:** add new linting rules for skipped and focused tests, and performance improvements ([a248154](https://github.com/kovrichard/portable-agent-layer/commit/a248154153d7056417244a7b54782fd02a956171))
* **flint:** add no-agent-import-in-core rule to stop core module imports leak agent-specific code ([7eba9f0](https://github.com/kovrichard/portable-agent-layer/commit/7eba9f0143bc50a0cf58fbc4676d602e54809b36))
* **flint:** add no-async-predicate rule to prevent async callbacks in array methods ([d10bba5](https://github.com/kovrichard/portable-agent-layer/commit/d10bba5be4bbb57eae4c10533d1701b5b8ec7402))
* **flint:** add no-consecutive-array-push and no-nested-ternary rules for improved code clarity ([6ef9269](https://github.com/kovrichard/portable-agent-layer/commit/6ef9269ba9c940cd35fc5da69ab268460c6706eb))
* **flint:** add no-floating-promise rule to prevent unhandled promise rejections ([665accd](https://github.com/kovrichard/portable-agent-layer/commit/665accd180fc9a44e26cc151b06069b59e160ce5))
* **flint:** add no-hardcoded-pal-home rule to enforce usage of paths module for PAL_HOME ([b51085d](https://github.com/kovrichard/portable-agent-layer/commit/b51085dd98b99d12248fabbee43b9a8a4268b92f))
* **flint:** add no-misused-promises rule to prevent misuse of async functions in non-async contexts ([91cdbca](https://github.com/kovrichard/portable-agent-layer/commit/91cdbca776da5f15c1171cc4a7d9207d72cac67d))
* **flint:** add no-nested-template-literals rule to prevent nested template literals ([f99d62f](https://github.com/kovrichard/portable-agent-layer/commit/f99d62f1f1cd8534c559d4ed405b47d852dfa420))
* **flint:** add no-raw-exit-in-lib rule to prevent process termination in library modules ([9f2e941](https://github.com/kovrichard/portable-agent-layer/commit/9f2e941775bf72b77d8a810adb2d507e2ef43f26))
* **flint:** add no-throw-string rule to prevent throwing plain strings ([92d0419](https://github.com/kovrichard/portable-agent-layer/commit/92d0419d8a04dc45253894675d78bef6028e032d))
* **flint:** add prefer-string-raw-regexp rule to enforce String.raw usage in RegExp templates ([5f8c06d](https://github.com/kovrichard/portable-agent-layer/commit/5f8c06dfac5821b161574acdcaa72c6da8ad2b1e))
* **flint:** add prefer-string-replaceall rule to encourage use of String.prototype.replaceAll ([6de2856](https://github.com/kovrichard/portable-agent-layer/commit/6de2856014ec043056f76a70142a266f428d7dd8))
* **flint:** enhance no-string-match rule to include auto-fix ([e60db36](https://github.com/kovrichard/portable-agent-layer/commit/e60db36866b2d4c8fd4b67e22d7df87ba4101b23))
* **flint:** enhance rule checks to utilize pre-read file contents for improved performance ([9eb1bd1](https://github.com/kovrichard/portable-agent-layer/commit/9eb1bd101039cbbd2eee3b6a16ad14b15e45cc16))
* **flint:** enhance violation reporting with detailed messages for linting rules ([801ff8e](https://github.com/kovrichard/portable-agent-layer/commit/801ff8e67bd5043f952d3db3f1a816f5a8b8ce19))
* **flint:** implement AST caching for improved performance and add cache clearing functionality ([78bbd71](https://github.com/kovrichard/portable-agent-layer/commit/78bbd7188a72f869308555974d7ed3bd42e864cd))
* **flint:** implement Flint linting framework with custom rules for TypeScript ([3243c56](https://github.com/kovrichard/portable-agent-layer/commit/3243c5610951324ac40feb590bd2c4f4a8642950))
* **flint:** implement prefer-nullish-coalescing-assign rule and auto-fix option ([85d800a](https://github.com/kovrichard/portable-agent-layer/commit/85d800a19667a134b4fa6144bf9400b80c07d211))
* **flint:** introduce flint.config.json and flint.rules.ts for custom linting rules ([5ce9674](https://github.com/kovrichard/portable-agent-layer/commit/5ce96745e9aa41840cbd51d51b1a94491b261ce8))
* **flint:** introduce new linting rules for optional chaining and date equality checks ([4ebde2c](https://github.com/kovrichard/portable-agent-layer/commit/4ebde2cca4e6c05981aa46e71c08f36eff735d6e))
* **flint:** introduce no-string-match rule to enforce usage of RegExp.exec() for non-global regexes ([9857f6d](https://github.com/kovrichard/portable-agent-layer/commit/9857f6d0ec858d3a6b45f927b662221d42c79037))
* **flint:** run on assets ([09de6e6](https://github.com/kovrichard/portable-agent-layer/commit/09de6e6011f1331e7f481565b1ae30a785a77c78))
* **flint:** use biome where possible ([3513c3f](https://github.com/kovrichard/portable-agent-layer/commit/3513c3fd685b0be21536d9382f7ec73061a5b0c4))
* **inject-retrieval:** enhance retrieval reminder functionality for opencode and cursor ([b8b8feb](https://github.com/kovrichard/portable-agent-layer/commit/b8b8feb1a4e9bb83fd07688638d3eeaccd45dd33))
* **isc:** add ISC management commands for adding, checking, and listing ISCs in project criteria ([ac4cbe5](https://github.com/kovrichard/portable-agent-layer/commit/ac4cbe57e055bab4b67ecdb5d9cee0009f965d20))
* **migrate:** implement non-destructive data migration command and update CLI help ([d1b274a](https://github.com/kovrichard/portable-agent-layer/commit/d1b274abac1e14a86b3279aa2a074efd14366e87))
* **persist:** add check to skip persisting if latest session already exists ([0703fea](https://github.com/kovrichard/portable-agent-layer/commit/0703fead4f520173b03bf1863fdb4c05c86a5ff2))
* **persist:** always persist last exchange in stop ([c968764](https://github.com/kovrichard/portable-agent-layer/commit/c968764843bc424cf2e3d22d3a885e52e14c88d5))
* **pre-compact-persist:** enhance handoff note generation and session management ([fefd400](https://github.com/kovrichard/portable-agent-layer/commit/fefd400703ef83d337fc16840520fd72c9554075))
* **project:** add set-path command to update project paths ([33f51ab](https://github.com/kovrichard/portable-agent-layer/commit/33f51ab9792fde16fe46d69bfe8091d437b3f6c4))
* **projects:** add support for displaying open ISCs in project criteria ([3f8517a](https://github.com/kovrichard/portable-agent-layer/commit/3f8517a74834def2f6fec9cd5dd91a73b94e1942))
* **projects:** add support for project constraints in active projects context ([a12a91d](https://github.com/kovrichard/portable-agent-layer/commit/a12a91d387ea4bc33a307f69d993dbe64087904a))
* **relationship:** enhance filtering of relationship notes and include cwd in session metadata ([a66c814](https://github.com/kovrichard/portable-agent-layer/commit/a66c81435c40b12f4d23b5fa5d81b6e3d0e9b4c5))
* **security:** add beforeShellExecution command for SecurityValidator and enhance input handling ([780d60e](https://github.com/kovrichard/portable-agent-layer/commit/780d60e5e124b5b3ea1e8c848d7de363595fc4da))
* **security:** add protection for PAL-deployed directories and enhance related tests ([bd73454](https://github.com/kovrichard/portable-agent-layer/commit/bd73454ba69d0a92be2c5c1d667d5f7e0eafa847))
* **security:** introduce PAL_INSTALLED_DIRS_RE regex and enhance actionable messages ([1eddb19](https://github.com/kovrichard/portable-agent-layer/commit/1eddb19f4d166e397d6b99a8bc0fe2b9fb081d14))
* **tests:** add comprehensive test suite for signals, time, token usage, and work tracking ([19cca44](https://github.com/kovrichard/portable-agent-layer/commit/19cca44c41aeae09e0a0d1c71e7af59d8c7f800c))

# [0.36.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.35.0...v0.36.0) (2026-05-12)


### Bug Fixes

* **vscode:** tests do not write outside the sandbox ([524ef78](https://github.com/kovrichard/portable-agent-layer/commit/524ef789becde3cd190f3757063a79ff6dda7b4a))


### Features

* **context-digests:** implement context digest handler and enhance system reminder ([0dde590](https://github.com/kovrichard/portable-agent-layer/commit/0dde590666e886041a3cd7421bb58664c488fc39))
* **context:** add synthesis digest handling and update settings management ([98ca655](https://github.com/kovrichard/portable-agent-layer/commit/98ca655d836fec904c7cfd04f9e6323ed745cc08))
* **context:** filter recent interaction notes and implement text truncation ([2937b11](https://github.com/kovrichard/portable-agent-layer/commit/2937b1179963d28b27d43dda233c31ad1447b826))
* **copilot:** enhance instruction file management and VS Code integration ([2aa556b](https://github.com/kovrichard/portable-agent-layer/commit/2aa556b39e3e3cdbd6d0f41bbb0aad8cd3c11fc8))
* **cursor:** implement context digest writing for Cursor installation and removal ([30b36fd](https://github.com/kovrichard/portable-agent-layer/commit/30b36fd894c21957afd391f5a17212df600a2f16))
* **handoff:** implement handoff note tool and update session intelligence capture ([18f7592](https://github.com/kovrichard/portable-agent-layer/commit/18f7592c149373f32335358785ae4ca84c9f682e))
* **opencode:** enhance installation and uninstallation processes with config.json updates ([cdbe1be](https://github.com/kovrichard/portable-agent-layer/commit/cdbe1bee774d927629c5d4c4c2d85c7dcfa777b6))
* **relationship:** introduce relationship-note tool for capturing session entries ([f489ed8](https://github.com/kovrichard/portable-agent-layer/commit/f489ed8f513a4ad0a64cd2e5d4a15c6df5341e8d))
* **semi-static:** reintroduce failure patterns loading and update context handling ([a5ad21e](https://github.com/kovrichard/portable-agent-layer/commit/a5ad21e355988e84b96446bf9771cf073f251853))
* **settings:** disable claude memory ([6814394](https://github.com/kovrichard/portable-agent-layer/commit/6814394c88d6952916703ef83ecb66c890a6514c))
* **steering-rules:** add guidelines for testing and verification practices ([f3de904](https://github.com/kovrichard/portable-agent-layer/commit/f3de90416d8f533648d4be59d97e8992e1e161e1))

# [0.35.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.34.0...v0.35.0) (2026-05-10)


### Features

* **presentation:** add print-specific elements for slide number and logo ([0c5abc4](https://github.com/kovrichard/portable-agent-layer/commit/0c5abc4aa5aee0e8d1c82d5bb2d057bb62c176f2))
* **presentation:** add print-specific styles to enhance layout for big-stat and quote sections ([d6b688c](https://github.com/kovrichard/portable-agent-layer/commit/d6b688c759abba63ff2161c51dbf51a898cbb8b6))
* **presentation:** implement print view for trainer notes ([4f8183a](https://github.com/kovrichard/portable-agent-layer/commit/4f8183aad2c6684cc08fd40f5fc81fc5cbe2b3cf))
* **templates:** update AGENTS.md.template to include project resume command ([de99b6c](https://github.com/kovrichard/portable-agent-layer/commit/de99b6cc8d76cda059ad38eb4787aedae97d981f))

# [0.34.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.33.0...v0.34.0) (2026-05-07)


### Features

* **cli:** add 'usage' command to summarize token usage and cost; update documentation ([cd049fe](https://github.com/kovrichard/portable-agent-layer/commit/cd049fe1ca323b3b13d1da69ee341d780b2991d6))

# [0.33.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.32.0...v0.33.0) (2026-05-06)


### Bug Fixes

* **presentation:** update build output behavior ([563c0db](https://github.com/kovrichard/portable-agent-layer/commit/563c0db813a9b28c599691dddbcbce0e934f19ff))
* remove pii from code ([f7a883c](https://github.com/kovrichard/portable-agent-layer/commit/f7a883c7792a771dedf509b09b2d6c7ff16cac61))


### Features

* **algorithm:** add guidance on demonstrating new checks with minimal examples ([e2390d8](https://github.com/kovrichard/portable-agent-layer/commit/e2390d88a360c0cadb5eff343f4accf40f3053bd))
* **auto-graduate:** implement auto-graduation handler for promoting patterns to wisdom-frame ([c312ca5](https://github.com/kovrichard/portable-agent-layer/commit/c312ca5cb5f225b3e3f1cb824a36e70e255cbde3))
* **presentation:** add linting rules for exercise slides to enforce title format and required notes ([9bc8757](https://github.com/kovrichard/portable-agent-layer/commit/9bc875776e9c49e53508dc40055ad675bb368987))
* **presentation:** add visual-line budget check for bullet-bearing slides ([31eca32](https://github.com/kovrichard/portable-agent-layer/commit/31eca323998d000faf0ebc8a349d37b02d81850f))
* **presentation:** enhance image handling and print styles in slides ([2b7f0f5](https://github.com/kovrichard/portable-agent-layer/commit/2b7f0f5e3cbfc1e622d502e018f319d1d7ce9eac))
* **presentation:** enhance linting rules for bullet length and note citations ([58a3053](https://github.com/kovrichard/portable-agent-layer/commit/58a3053eb967d78b597bee365dc76e778b1c70b3))
* **presentation:** implement dynamic code font scaling based on line count in slides ([f5b6b97](https://github.com/kovrichard/portable-agent-layer/commit/f5b6b97792b9e540b755831ceabceb4a689dc9ce))
* **presentation:** introduce new deck-scope linting rules for visual rhythm and block structure ([c686aa8](https://github.com/kovrichard/portable-agent-layer/commit/c686aa8e34b03507644d444b358c250d546b47ef))
* **presentation:** refine monotone rhythm check to detect periodic patterns in slide layouts ([52d2845](https://github.com/kovrichard/portable-agent-layer/commit/52d2845bcea82e09b7e1b72d551909b3ec0ad2bb))
* **presentation:** update syntax highlighting theme to GitHub Dark ([9f21a3d](https://github.com/kovrichard/portable-agent-layer/commit/9f21a3dddf9d1d2b1cb7c4bd29b881aff0c41707))
* **project:** add projectTouch handler on stop ([b6c9a1e](https://github.com/kovrichard/portable-agent-layer/commit/b6c9a1e1d267e8e206852f8e5b36af3541a78d20))
* **project:** introduce project lifecycle management with CLI integration and state persistence ([9a2a5c6](https://github.com/kovrichard/portable-agent-layer/commit/9a2a5c6ae6bf2d9788b4015cdd33afbe6734712f))
* **projects:** add support for stable facts in project lifecycle management ([6f2ba2a](https://github.com/kovrichard/portable-agent-layer/commit/6f2ba2a437221f550e5f2ae688661bc10d0c0269))
* **projects:** implement active projects context loading and update project settings ([fe14fd6](https://github.com/kovrichard/portable-agent-layer/commit/fe14fd6bb3a1de72f3c51c418e74f13cdf049e4e))
* **projects:** introduce new project management skill ([4f38795](https://github.com/kovrichard/portable-agent-layer/commit/4f387950ffd723c4cee2fdcb901ae00e75c7ebe5))
* **projects:** show limited context when not in the directory of the project ([4161713](https://github.com/kovrichard/portable-agent-layer/commit/41617132f737783ef818a0b0ce48d3a128a73c38))
* **retrieval:** implement retrieval index and scoring mechanism for prompt context injection ([377006b](https://github.com/kovrichard/portable-agent-layer/commit/377006b2ab678493a752da8c672c15d893c74d36))

# [0.32.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.31.0...v0.32.0) (2026-05-01)


### Features

* **consulting-report:** add three new components ([2299f98](https://github.com/kovrichard/portable-agent-layer/commit/2299f98f8cccf061359114bc94bbc00128bc6e59))

# [0.31.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.30.1...v0.31.0) (2026-05-01)


### Bug Fixes

* **consulting-report:** update branding field and remove outdated template files ([88563a3](https://github.com/kovrichard/portable-agent-layer/commit/88563a38b2eab3b870e58008cbce3a4f294d6f7f))


### Features

* **consulting-report:** add dev server tool for live preview and enhance scaffold options ([3bbf651](https://github.com/kovrichard/portable-agent-layer/commit/3bbf65179578aa1113713ae44640727dbefdad0b))
* **consulting-report:** create consulting report demo with structured components and styles ([c167e0b](https://github.com/kovrichard/portable-agent-layer/commit/c167e0b492222d1c067606b71eb7fcdb48d5dfae))
* **consulting-report:** implement comprehensive report template with dynamic components ([19bdd76](https://github.com/kovrichard/portable-agent-layer/commit/19bdd76c5c09c14152b09636e4671f2a7ebd63a5))

## [0.30.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.30.0...v0.30.1) (2026-04-30)


### Bug Fixes

* **ci:** use client id instead of app id ([16ae715](https://github.com/kovrichard/portable-agent-layer/commit/16ae71536124b1ba6676b0d4b80a43fa1e9f57df))

# [0.30.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.29.1...v0.30.0) (2026-04-30)


### Features

* enhance presentation skill, introduce knip, organize ci actions ([735dfdb](https://github.com/kovrichard/portable-agent-layer/commit/735dfdbf5aedfd99f69a68855741c8afbef65f3c))

## [0.29.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.29.0...v0.29.1) (2026-04-29)


### Bug Fixes

* make update work on npm ([b2a06cb](https://github.com/kovrichard/portable-agent-layer/commit/b2a06cb204407a04e4b63d580b735b5187c7f210))

# [0.29.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.28.1...v0.29.0) (2026-04-28)


### Features

* **hooks:** add PreCompact and CompactRecover hooks for session state management ([3c5142b](https://github.com/kovrichard/portable-agent-layer/commit/3c5142b9faba9b13a072b8dad654c361aac3171e))
* **presentation:** add new skill for creating branded HTML presentations from markdown ([0d236fb](https://github.com/kovrichard/portable-agent-layer/commit/0d236fb6f471f62446abbed5cc741ad4bd589afa))

## [0.28.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.28.0...v0.28.1) (2026-04-27)


### Bug Fixes

* do not break package mode when .git is missing ([b33baea](https://github.com/kovrichard/portable-agent-layer/commit/b33baea3dc66040c2a9b777d1075733637fab7de))

# [0.28.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.27.1...v0.28.0) (2026-04-26)


### Bug Fixes

* update cache write metrics to cover opus 4.7, fix caching costs ([e0061b1](https://github.com/kovrichard/portable-agent-layer/commit/e0061b158f7dc68b12f42058b2d2beca92276184))


### Features

* add cross-platform desktop notification support ([2b47209](https://github.com/kovrichard/portable-agent-layer/commit/2b47209f708c1d822e66ebf140713118e2ca7bf1))

## [0.27.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.27.0...v0.27.1) (2026-04-21)


### Bug Fixes

* update playwright install command ([922113d](https://github.com/kovrichard/portable-agent-layer/commit/922113d3ea75723c2481a15806361c9f8d2f98b7))

# [0.27.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.26.1...v0.27.0) (2026-04-21)


### Bug Fixes

* ignore playwright install in tests ([51f4d1a](https://github.com/kovrichard/portable-agent-layer/commit/51f4d1a85621b95c41a24f63544f04d751086917))


### Features

* **consulting-report:** add scaffolding and PDF generation tools for consulting reports ([d1bb28b](https://github.com/kovrichard/portable-agent-layer/commit/d1bb28bc952984bebc4612c8c29a0609a2602715))
* **create-pdf:** add markdown to PDF conversion tool using Playwright ([db4eba4](https://github.com/kovrichard/portable-agent-layer/commit/db4eba46aaa255eb5a3544079ac7b7d7e99adfe6))
* **doctor:** check playwright ([dbf7793](https://github.com/kovrichard/portable-agent-layer/commit/dbf779384056ee25d7be393dc87fcf7c3925f775))

## [0.26.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.26.0...v0.26.1) (2026-04-04)


### Bug Fixes

* remove setup.json from doctor ([79fc3a8](https://github.com/kovrichard/portable-agent-layer/commit/79fc3a8484dc9636bbbb51257222413e0bf90826))

# [0.26.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.25.0...v0.26.0) (2026-04-04)


### Features

* **setup:** implement interactive TELOS setup with project prompts and context management ([267cc63](https://github.com/kovrichard/portable-agent-layer/commit/267cc63191723f821d697b52d209d2d8c8e21ad0))
* **token-usage:** add self-model to TokenCaller and log usage in self-model composition ([2bd345f](https://github.com/kovrichard/portable-agent-layer/commit/2bd345f75ede802012bad926f8897ab3c34d4256))

# [0.25.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.24.2...v0.25.0) (2026-04-03)


### Features

* **copilot:** add Copilot support ([ded1bfb](https://github.com/kovrichard/portable-agent-layer/commit/ded1bfb545ab05e565515d2779623123c89f88c2))

## [0.24.2](https://github.com/kovrichard/portable-agent-layer/compare/v0.24.1...v0.24.2) (2026-04-03)


### Bug Fixes

* **doctor:** add checks for hook registrations and plugin installations ([45d22e7](https://github.com/kovrichard/portable-agent-layer/commit/45d22e79b6734e10d587593530d5272a2e3a46ad))
* **doctor:** add package, skill, settings, agents.md, and claude.md check to doctor ([3dfdd92](https://github.com/kovrichard/portable-agent-layer/commit/3dfdd9206ecf1428d00a2376d2bcb5a384df2c02))

## [0.24.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.24.0...v0.24.1) (2026-04-03)


### Bug Fixes

* **doctor:** add missing api keys to it ([9ecf45d](https://github.com/kovrichard/portable-agent-layer/commit/9ecf45d8210f37e6c90daf2eec289f06eac6a272))

# [0.24.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.23.1...v0.24.0) (2026-03-27)


### Bug Fixes

* remove dead code ([36d087b](https://github.com/kovrichard/portable-agent-layer/commit/36d087b905d6924b0478b1906cffd82362875a5a))


### Features

* add SONNET_MODEL and implement self-model synthesis tool ([324fb5e](https://github.com/kovrichard/portable-agent-layer/commit/324fb5e37509183639451aab82651a19ce5ee704))
* **self-model:** add self-model auto-trigger and enhance synthesis with previous model comparison ([ea90d48](https://github.com/kovrichard/portable-agent-layer/commit/ea90d48043d4e2f185e72395200b1c8751ce878d))
* **self-model:** add self-model loading functionality and integrate into system reminder ([dedb211](https://github.com/kovrichard/portable-agent-layer/commit/dedb2111e75c69ab0952e4950eb97ba592a8371b))
* **self-model:** implement archiving for self-model updates and refactor paths ([0c10906](https://github.com/kovrichard/portable-agent-layer/commit/0c1090660cb7ccf53f6457ceaed9f9aef4ec9967))

## [0.23.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.23.0...v0.23.1) (2026-03-27)


### Bug Fixes

* add principle field to failure and rating handlers for enhanced context ([c0c4bbc](https://github.com/kovrichard/portable-agent-layer/commit/c0c4bbc2bdd6b7e309092fac5604f5746272c2f9))
* add principle to explicit ratings to ([096a667](https://github.com/kovrichard/portable-agent-layer/commit/096a667c3186b0cf61e95bd8d6f3d32d2162842b))
* **relationship:** collect opinions faster ([7648909](https://github.com/kovrichard/portable-agent-layer/commit/7648909b82499211db56a3a0691bc200fc31ba8e))

# [0.23.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.22.0...v0.23.0) (2026-03-27)


### Features

* **algorithm:** introduce effort levels ([d4eb705](https://github.com/kovrichard/portable-agent-layer/commit/d4eb70557ab48c0801233d8113c01a43d5fe7171))
* introduce .pal home, generalize subagents, merge session end logic ([7c25065](https://github.com/kovrichard/portable-agent-layer/commit/7c25065d8dd70b1fe3745374b72e9331f16fc7bb))

# [0.22.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.21.0...v0.22.0) (2026-03-26)


### Bug Fixes

* remove dead code ([53e4d40](https://github.com/kovrichard/portable-agent-layer/commit/53e4d4029db75701865ec5176b84b47eee149acd))


### Features

* add algorithm reflection logging and update documentation ([5416c9d](https://github.com/kovrichard/portable-agent-layer/commit/5416c9db8e877899f62fafe2ae5dfc0c35b9ed65))
* implement skill index generation for the algorithm, enrich observe step ([1ca0a16](https://github.com/kovrichard/portable-agent-layer/commit/1ca0a1686ed18a54b0d32a98b038d7a07d638a23))

# [0.21.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.20.0...v0.21.0) (2026-03-26)


### Features

* introduce new agents, store project memory ([2c21b9c](https://github.com/kovrichard/portable-agent-layer/commit/2c21b9cae17a4df7639e4333a3a8275d1bd1207e))

# [0.20.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.19.0...v0.20.0) (2026-03-26)


### Features

* add pdf creator script ([a0608c9](https://github.com/kovrichard/portable-agent-layer/commit/a0608c9956a333508d1919530c8f1d0bfaba6bc2))

# [0.19.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.18.1...v0.19.0) (2026-03-25)


### Features

* **research:** introduce grok researcher subagent ([216392b](https://github.com/kovrichard/portable-agent-layer/commit/216392b28e08d7ad2565d9fcf7a599ee9209bf95))

## [0.18.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.18.0...v0.18.1) (2026-03-25)


### Bug Fixes

* **tools:** allowlist agent tools ([3e458d6](https://github.com/kovrichard/portable-agent-layer/commit/3e458d63cd27ab31cb3332d858ba742ca2210382))

# [0.18.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.17.0...v0.18.0) (2026-03-25)


### Bug Fixes

* **tools:** make the wisdom frame and analyze tools symlinks to be callable from anywhere ([248a03c](https://github.com/kovrichard/portable-agent-layer/commit/248a03c64cbbda2d7cd730b961ecbf0b7575b769))


### Features

* add 5th step to algorithm, add wisdom frame updater ([b29a5f4](https://github.com/kovrichard/portable-agent-layer/commit/b29a5f4efdc495a4746ab66fda413c3b5e19c97f))
* add tests to wisdom frame updater ([2455f63](https://github.com/kovrichard/portable-agent-layer/commit/2455f63b2c87e62c4191897e600dd6077d6f92ab))

# [0.17.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.16.0...v0.17.0) (2026-03-25)


### Features

* add partial codex support ([863e06d](https://github.com/kovrichard/portable-agent-layer/commit/863e06d9ce4ade14ce7c64715d3140f86f14fd62))

# [0.16.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.15.1...v0.16.0) (2026-03-25)


### Bug Fixes

* **cursor:** make agents.md work ([d93e4fa](https://github.com/kovrichard/portable-agent-layer/commit/d93e4fa606248165c0fec98d3877cec3cdc89adf))
* **cursor:** make context injection work ([39efb5c](https://github.com/kovrichard/portable-agent-layer/commit/39efb5c3774d6597697464336977f8e7f0f3efdd))


### Features

* **agent:** implement agent detection and response formatting for Cursor and Claude Code ([193894b](https://github.com/kovrichard/portable-agent-layer/commit/193894b578c43166d0c99ce294f3e67f5a7d3060))
* introduce cursor skill and agent support ([09e4a92](https://github.com/kovrichard/portable-agent-layer/commit/09e4a92752c304c2f4f10ee42897eae01378a137))

## [0.15.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.15.0...v0.15.1) (2026-03-25)


### Bug Fixes

* **usage:** adjust model usage print style ([004b407](https://github.com/kovrichard/portable-agent-layer/commit/004b407702b5e64739cdf499aac7fb59e5394208))

# [0.15.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.14.1...v0.15.0) (2026-03-25)


### Features

* **telos:** enhance update tool with ID support for deduplication and replacement ([2c602db](https://github.com/kovrichard/portable-agent-layer/commit/2c602dbacd067ed242384172cb4b0a97b1cb8945))

## [0.14.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.14.0...v0.14.1) (2026-03-25)


### Bug Fixes

* **relationship:** set last reflection date again when creating report ([c64a56f](https://github.com/kovrichard/portable-agent-layer/commit/c64a56f444b41d9b3ef3e458310ab9cf11930670))

# [0.14.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.13.0...v0.14.0) (2026-03-25)


### Bug Fixes

* **opinion:** update confidence values in opinion creation and evidence addition ([eb827be](https://github.com/kovrichard/portable-agent-layer/commit/eb827be5af66b8000c008b270188307fd36dab86))


### Features

* **opinion:** add deduplication in opinion management ([dd8aebd](https://github.com/kovrichard/portable-agent-layer/commit/dd8aebd3776ac71a9f7a87fa7f7b570876f3e4fe))
* **text-similarity:** add stemming functions to normalize keywords in text extraction ([fedc22c](https://github.com/kovrichard/portable-agent-layer/commit/fedc22c1871bcdd4995c43d7f664b7868e95bdc9))

# [0.13.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.12.0...v0.13.0) (2026-03-24)


### Bug Fixes

* **session-name:** enable detached background process for Haiku inference upgrade ([5db86fb](https://github.com/kovrichard/portable-agent-layer/commit/5db86fb040ca339145fb327befea955125d41241))
* update opinion tracking docs ([f4748c4](https://github.com/kovrichard/portable-agent-layer/commit/f4748c43bbd91fcb89c5fbfdd652cd0c73ce3edc))


### Features

* **opinion:** introduce Opinion Tracker skill and tool ([03899c7](https://github.com/kovrichard/portable-agent-layer/commit/03899c7f868e528de0f26ea34edbf373e820a194))
* **routing:** add system architecture content ([c0d59d0](https://github.com/kovrichard/portable-agent-layer/commit/c0d59d05f014723de32fdc4e87c7051827df8d2d))
* **routing:** add system readme and architecture template ([c8bba51](https://github.com/kovrichard/portable-agent-layer/commit/c8bba5181ec79916d16608dd767f9ac09d086023))
* **routing:** add system readme content ([b6c3413](https://github.com/kovrichard/portable-agent-layer/commit/b6c3413dde923ece13b043e088c1de9273b55979))

# [0.12.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.11.0...v0.12.0) (2026-03-24)


### Features

* **PAL:** enhance identity setup with interactive prompts and update configuration handling ([c04e9aa](https://github.com/kovrichard/portable-agent-layer/commit/c04e9aad251873965efe6f8c13cb6e9d0eac1b12))
* **PAL:** introduce algorithm mode for complex work ([3d8f8ac](https://github.com/kovrichard/portable-agent-layer/commit/3d8f8acad6376590aac7bdaffcd87a522c61b777))
* **PAL:** introduce pal-settings.json for dynamic context and startup file loading ([dcdf7b7](https://github.com/kovrichard/portable-agent-layer/commit/dcdf7b749e8d14e47298e9f609350453c8d3f381))

# [0.11.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.10.0...v0.11.0) (2026-03-24)


### Features

* **PAL:** add settings template for Claude integration and implement merge/unmerge functionality ([d59f1f4](https://github.com/kovrichard/portable-agent-layer/commit/d59f1f4c046f68f909ceb993e0da9d620c0e194d))
* **PAL:** introduce modular context routing ([ada64aa](https://github.com/kovrichard/portable-agent-layer/commit/ada64aa8b4392308ec9761349f7746067a4f85b6))
* **skills:** use self-contained skill scripts ([dd5bdb7](https://github.com/kovrichard/portable-agent-layer/commit/dd5bdb7ca24a06e1dbf46140a27892e524406cac))
* **telos:** implement update tool for TELOS files ([8ca8373](https://github.com/kovrichard/portable-agent-layer/commit/8ca83737c419747cefb2a23abc5e49f6957d6d67))

# [0.10.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.9.0...v0.10.0) (2026-03-23)


### Bug Fixes

* do not include analysis reports in the context ([2cecef7](https://github.com/kovrichard/portable-agent-layer/commit/2cecef744fb579bef4c378ac4a137e713ada03b5))


### Features

* **graduation:** add path property to analysis entries and enhance logging in analyze tool ([403e0b9](https://github.com/kovrichard/portable-agent-layer/commit/403e0b94b6aefaa91a143ce2dd0bbe9a7d6d46df))
* **opinion:** add opinion tracking tool and update documentation ([951c802](https://github.com/kovrichard/portable-agent-layer/commit/951c80261176652b086b9ab83b4f295dab6c512f))
* **opinions:** implement opinion management system with CRUD operations and context loading ([a084230](https://github.com/kovrichard/portable-agent-layer/commit/a0842305a4da2b255ec3321ed3082d15cc41e256))
* **reflect:** implement auto-trigger for relationship reflect ([fc53354](https://github.com/kovrichard/portable-agent-layer/commit/fc53354b4ba70bef20ecb5412e4dac637b7f3f29))
* **relationship:** add belief type to observations ([3f69de3](https://github.com/kovrichard/portable-agent-layer/commit/3f69de3d06a0e794ae74bf6c40b09f4633babb41))
* **session:** enhance session naming logic to avoid duplicates and improve keyword extraction ([3096da5](https://github.com/kovrichard/portable-agent-layer/commit/3096da5a31a5a223b00954a15b9ce27fef3c026d))
* **steering:** add steering rules template and integrate into AGENTS.md ([f961f1d](https://github.com/kovrichard/portable-agent-layer/commit/f961f1df82f356bddb384c5a5a39c55e71aa2890))
* **work-learning:** add current working directory to work learning capture ([f28975b](https://github.com/kovrichard/portable-agent-layer/commit/f28975b25c96256f324ebfdc30e81fabc3d39cbc))

# [0.9.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.8.1...v0.9.0) (2026-03-23)


### Bug Fixes

* **log:** adjust import format ([25e1df7](https://github.com/kovrichard/portable-agent-layer/commit/25e1df74b859dac3c7b2b61c28c779754e4e9599))
* **opencode:** clean up legacy files ([fdb59b7](https://github.com/kovrichard/portable-agent-layer/commit/fdb59b773d93c532f6f19925510085cf104a2cb9))
* **opencode:** make it align with claude code's way of rating ([403f9b4](https://github.com/kovrichard/portable-agent-layer/commit/403f9b4f62efd7cba87153480354f495c3baf1c0))


### Features

* **rating:** better categorize explicit ratings ([4904cf2](https://github.com/kovrichard/portable-agent-layer/commit/4904cf250b3a14e9b254b4877534831d7c2dd44a))
* **security:** add new hook-managed files and directories ([14429fc](https://github.com/kovrichard/portable-agent-layer/commit/14429fc26964191a6b211e10a845f8a86ec9536f))

## [0.8.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.8.0...v0.8.1) (2026-03-23)


### Bug Fixes

* **update-check:** update notice message to reflect new `pal cli update` command ([c9702d0](https://github.com/kovrichard/portable-agent-layer/commit/c9702d00a5af6ca2cdb43a77b02ac5a07040fa35))

# [0.8.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.7.0...v0.8.0) (2026-03-23)


### Features

* **cli:** add `pal cli update` command to update PAL and reinstall hooks ([dffa191](https://github.com/kovrichard/portable-agent-layer/commit/dffa19138643a00633bcc770f22df2d3dbf22c7d))

# [0.7.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.6.2...v0.7.0) (2026-03-23)


### Features

* **update-check:** implement update checker to notify users of available updates ([67e30be](https://github.com/kovrichard/portable-agent-layer/commit/67e30bed75145951625aca4d14c5e1c7bf2ae598))

## [0.6.2](https://github.com/kovrichard/portable-agent-layer/compare/v0.6.1...v0.6.2) (2026-03-23)


### Bug Fixes

* **failure:** streamline failure capture process and update conversation summary format ([f921ecb](https://github.com/kovrichard/portable-agent-layer/commit/f921ecbc29eceeee844a648865d6309a85afdef1))

## [0.6.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.6.0...v0.6.1) (2026-03-23)


### Bug Fixes

* **summary:** make it work on windows ([163f3a8](https://github.com/kovrichard/portable-agent-layer/commit/163f3a81e83bf33271f01431644f9ad55bb8fced))

# [0.6.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.5.0...v0.6.0) (2026-03-23)


### Features

* **graduation:** add emerging patterns to graduation results and update filtering logic ([05495e9](https://github.com/kovrichard/portable-agent-layer/commit/05495e9cd17d03d93b0132b7244b8330e68884e6))

# [0.5.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.4.0...v0.5.0) (2026-03-23)


### Features

* **principles:** add evaluation tool for generating and comparing principles ([53c0a2e](https://github.com/kovrichard/portable-agent-layer/commit/53c0a2ec16be154e5d6cc19a78319e7a8b3fa624))

# [0.4.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.3.0...v0.4.0) (2026-03-22)


### Bug Fixes

* **failure:** correctly order assistant and user messages in the prompt ([4019c14](https://github.com/kovrichard/portable-agent-layer/commit/4019c1425115353f306c37db9a9d49f49467b73a))
* **failures:** add quotes to front matter strings ([9f3bd06](https://github.com/kovrichard/portable-agent-layer/commit/9f3bd069b5424d00f19edde7044731bac06a5a3a))
* **inference:** increase maxTokens and timeout for failure and work-learning handlers ([9199ef1](https://github.com/kovrichard/portable-agent-layer/commit/9199ef178a9e036e326a42d28564ab6b268f8fa2))


### Features

* add wisdom graduation logic ([ed4d083](https://github.com/kovrichard/portable-agent-layer/commit/ed4d0835d9658dd015850c7d81026b326cef9cdd))
* **cli:** add hook health check and env var check to doctor command ([67ed313](https://github.com/kovrichard/portable-agent-layer/commit/67ed313932190b2da28f0815676032520752d1de))
* **frontmatter:** implement lightweight YAML frontmatter parser and serializer ([7ad9151](https://github.com/kovrichard/portable-agent-layer/commit/7ad91512575e1378e8ea62ecdfe07bf54cedc533))
* **pricing:** add model pricing configuration and enhance cost calculation logic ([9d93b71](https://github.com/kovrichard/portable-agent-layer/commit/9d93b7111f523eb432e7d49c86c55510277b5878))
* **security:** add new hook-managed files for tags and graduated data ([0a743c9](https://github.com/kovrichard/portable-agent-layer/commit/0a743c9376140fcbd30a1210244858bf288820d6))
* **tags:** add pending tag suggestions to doctor command output ([7938729](https://github.com/kovrichard/portable-agent-layer/commit/79387293d016c7abbc00500137d6491ecde47c28))
* **tags:** implement tag management for semantic grouping and enhance inference prompts ([b7a5810](https://github.com/kovrichard/portable-agent-layer/commit/b7a58107f41a748eb3e224afa786e5983b8676fc))

# [0.3.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.2.1...v0.3.0) (2026-03-22)


### Bug Fixes

* **cli:** allow CI/tests to skip agent detection in doctor command ([a2eac5f](https://github.com/kovrichard/portable-agent-layer/commit/a2eac5f55f55ea753c95022f1aae8f440d43b97b))


### Features

* **cli:** add 'doctor' command to check system health and prerequisites ([894f1a1](https://github.com/kovrichard/portable-agent-layer/commit/894f1a153665d29d77790604fd56c96ca3accf1a))
* implement README sync validation to ensure documentation reflects code changes ([4a5721b](https://github.com/kovrichard/portable-agent-layer/commit/4a5721b8de5958a9175a5dd499c46447e991d448))

## [0.2.1](https://github.com/kovrichard/portable-agent-layer/compare/v0.2.0...v0.2.1) (2026-03-22)


### Bug Fixes

* **ci:** add back id-token permission ([f8a3535](https://github.com/kovrichard/portable-agent-layer/commit/f8a353525003295d4a6447956828365836d89cf2))
* **ci:** add missing token to checkout ([a35b296](https://github.com/kovrichard/portable-agent-layer/commit/a35b2968d225b86b4f8340a36238ba942dd04608))
* use app token for release ([38ab974](https://github.com/kovrichard/portable-agent-layer/commit/38ab97451e5580880014bed927368d061e88c636))


### Performance Improvements

* merge pal runner and cli into a single script ([08fe475](https://github.com/kovrichard/portable-agent-layer/commit/08fe475359008765112e2e0ec4d2daa77ff27b36))

# [0.2.0](https://github.com/kovrichard/portable-agent-layer/compare/v0.1.0...v0.2.0) (2026-03-22)


### Bug Fixes

* add back debug logs ([358c299](https://github.com/kovrichard/portable-agent-layer/commit/358c2993cce086b9d7647851ddd0035b51a521c7))
* adjust log path in skill ([afa2758](https://github.com/kovrichard/portable-agent-layer/commit/afa2758fee1b7870b7721cf535dd9815222612ab))
* **claude:** use relative path for claude.md ([22a6a9e](https://github.com/kovrichard/portable-agent-layer/commit/22a6a9e57c2dcbf4e3a26e2634fe62e6618551d0))
* clean up relationship noise ([e7a3706](https://github.com/kovrichard/portable-agent-layer/commit/e7a3706b5f050ca823117db867bb8029785fd0e9))
* deduplicate session notes ([8c0bf55](https://github.com/kovrichard/portable-agent-layer/commit/8c0bf553ff13080cf4547264488a67c570b01899))
* handle duplicate wisdom frames, only store user messages ([7f0baf1](https://github.com/kovrichard/portable-agent-layer/commit/7f0baf1885914001915ab6b70d1572bbac853339))
* improve error handling in session stop process ([9329917](https://github.com/kovrichard/portable-agent-layer/commit/9329917332baa24040640fd47dc5de9536265390))
* improve symlink handling for skills on Windows and Unix ([b2629b1](https://github.com/kovrichard/portable-agent-layer/commit/b2629b1ebe6e48f46f3b42fba9c76e7fd3ca8fac))
* improve symlink removal logic in copySkills function ([bf6a731](https://github.com/kovrichard/portable-agent-layer/commit/bf6a7314c95c14c95ddf77d2c334a786c1f6f859))
* make opencode history work ([509d393](https://github.com/kovrichard/portable-agent-layer/commit/509d393a96619c5a4bcc9590f3309077969f8576))
* make rating work ([cf9b550](https://github.com/kovrichard/portable-agent-layer/commit/cf9b550b95c4215dd96b855c7115cfdbecd9f49a))
* make rating work in opencode too ([0abd023](https://github.com/kovrichard/portable-agent-layer/commit/0abd023b977995303064be8f69eacaca04ac5b25))
* make skills work ([018181f](https://github.com/kovrichard/portable-agent-layer/commit/018181fd4f8182389f24a63917c057af38aac5fa))
* parse failures correctly ([66e06e0](https://github.com/kovrichard/portable-agent-layer/commit/66e06e00a94cc9b40cd01a42e64a1e2a5ffd5fe4))
* populate pai debug to opencode plugin ([286c4b5](https://github.com/kovrichard/portable-agent-layer/commit/286c4b54380e82cc7feae37d8bd1c3f223dad966))
* remove dead code, add time to context ([5913a61](https://github.com/kovrichard/portable-agent-layer/commit/5913a61cfb52ace6d8062c70c179459c29d5e149))
* update export file filtering to exclude hidden files ([ceb45ba](https://github.com/kovrichard/portable-agent-layer/commit/ceb45ba92da55093992f09a1bb879e5461af113b))
* update paths on windows ([72e02ae](https://github.com/kovrichard/portable-agent-layer/commit/72e02aedb4f7d9c07e934d4d05d844f86200a988))
* update writeLearningMarkdown to include responsePreview for better context in ratings ([bcbb91d](https://github.com/kovrichard/portable-agent-layer/commit/bcbb91dd106547133378a1c09b922111a6be5045))
* use correct logic to read learnings ([109e412](https://github.com/kovrichard/portable-agent-layer/commit/109e4121b7f726647add999d2c3167dcfea03eca))
* use correct schema ([124c7f7](https://github.com/kovrichard/portable-agent-layer/commit/124c7f70c11b06d811702fd4a7541f8749973b12))
* use forward slashes for pai dir ([0f2f242](https://github.com/kovrichard/portable-agent-layer/commit/0f2f242b37d45a44220a12b29ce7dd063b8fcc6c))


### Features

* add ai identity startup step ([0b48fe3](https://github.com/kovrichard/portable-agent-layer/commit/0b48fe329379a21f2f9f3802b884d9a8b2d6eb70))
* add CLI entry point and implement core commands for PAL ([3f15558](https://github.com/kovrichard/portable-agent-layer/commit/3f15558fde103adae8a7269d86efd3a870e1558a))
* add CLI tool and wrapper script for session summary after Claude Code execution ([1ae3ff5](https://github.com/kovrichard/portable-agent-layer/commit/1ae3ff5960f6c996b9b7ee39f5399ddf2363031e))
* add commitlint ([df63cee](https://github.com/kovrichard/portable-agent-layer/commit/df63cee9ee8eb0449b1f34bac9e533a637df7613))
* add cross-frame synthesis functionality ([457c328](https://github.com/kovrichard/portable-agent-layer/commit/457c3282cb5c4d079aa087f3c29319e3e58731a8))
* add dynamic CLAUDE.md generation functionality ([082e50d](https://github.com/kovrichard/portable-agent-layer/commit/082e50d48789a991ae40fe3681c5fb18abc308fa))
* add fyzz-chat-api tool for accessing Fyzz Chat conversations and projects via CLI ([616c9d9](https://github.com/kovrichard/portable-agent-layer/commit/616c9d9635c9f2b7450a93d0c270ca6ea4c60314))
* add Haiku model constants and implement token cost CLI tool for usage analysis ([4366b45](https://github.com/kovrichard/portable-agent-layer/commit/4366b457fbfed3af28a51d0fedc41936414984e1))
* add logging to inference ([ec7a5a1](https://github.com/kovrichard/portable-agent-layer/commit/ec7a5a191cc718c3033c16adcd813f4bc06ebce3))
* add new research agent definitions for claude-researcher, investigative-researcher, and multi-perspective-researcher with detailed methodologies and output formats ([d883ccf](https://github.com/kovrichard/portable-agent-layer/commit/d883ccf5e550c2413ef4ac41dc7e87146a45495b))
* add PDF download tool and update export/import commands for consistency ([121434a](https://github.com/kovrichard/portable-agent-layer/commit/121434a5b9d0896845336d9d82b8075b48d4941a))
* add PowerShell wrapper scripts for Claude Code with session summary functionality ([3210b18](https://github.com/kovrichard/portable-agent-layer/commit/3210b18c76c10de2682c3c8ca9e62bd326535e30))
* add reflection handler for session insights ([0fbe133](https://github.com/kovrichard/portable-agent-layer/commit/0fbe133b71396bf90b5b026cd34120756fb03298))
* add relationship capture functionality ([7659b80](https://github.com/kovrichard/portable-agent-layer/commit/7659b8012bd5cde137045f175f44d9383fd48f82))
* add skill guard ([f3eb25f](https://github.com/kovrichard/portable-agent-layer/commit/f3eb25f3d2017f6979298d97e0e85a1bb865415a))
* add tools for pattern synthesis and relationship reflection analysis ([8afcf3d](https://github.com/kovrichard/portable-agent-layer/commit/8afcf3dce22c6dca23a980fa6451e055b4d47421))
* add windows support ([31e8806](https://github.com/kovrichard/portable-agent-layer/commit/31e88067f2e369c2959fcaa0c93b5a1098047065))
* add youtube-analyze tool and skill for analyzing YouTube videos ([df175f1](https://github.com/kovrichard/portable-agent-layer/commit/df175f191cd493fde075cbd15e7abf16c83e3a50))
* configure husky ([51d657b](https://github.com/kovrichard/portable-agent-layer/commit/51d657bf1e41e7642667a61031c2a4417f006e55))
* enhance context loading and session management ([085d2c5](https://github.com/kovrichard/portable-agent-layer/commit/085d2c592159de37749706820fb00a905e1ea6cc))
* enhance environment setup in install.ts ([998d416](https://github.com/kovrichard/portable-agent-layer/commit/998d41690606752276167808f249ba7f9242d791))
* enhance failure capture with AI-driven root cause analysis and improved context handling ([e1c1cd4](https://github.com/kovrichard/portable-agent-layer/commit/e1c1cd4abbf87e4387e6a78963349fa70fccb27e))
* enhance failure capture with optional detailed context and remove learning handler ([21c9fb8](https://github.com/kovrichard/portable-agent-layer/commit/21c9fb85d620e7b73ca5ec6d94da5460dd4e96df))
* enhance learning capture with session deduplication and structured tracking ([46eef3e](https://github.com/kovrichard/portable-agent-layer/commit/46eef3e9c16f87d8b3be2f8d8c98e49bb6511ce7))
* enhance relationship observation capture with inference and session validation ([9a13356](https://github.com/kovrichard/portable-agent-layer/commit/9a13356823d6c2ded6a17703360fa63300e1ccab))
* enhance session name generation with background inference upgrade ([8e6ab21](https://github.com/kovrichard/portable-agent-layer/commit/8e6ab2110925f3af30ed6886c1fafdbd48e7f28c))
* enhance StopOrchestrator and rating handler functionality ([164a4c1](https://github.com/kovrichard/portable-agent-layer/commit/164a4c1fccf836074515dcfb6c60f7f9415604ea))
* enhance title generation for work learning sessions using AI inference for improved context ([a63017c](https://github.com/kovrichard/portable-agent-layer/commit/a63017c531f39a7f587a2461ec9ff8edfc2414f5))
* enhance work learning session capture with improved message tracking and inference ([07a7a0e](https://github.com/kovrichard/portable-agent-layer/commit/07a7a0e0bb6c085b0e41d97205b285279a481eaa))
* expand entity management to include links and sources with deduplication logic ([3687870](https://github.com/kovrichard/portable-agent-layer/commit/3687870b795d51dfc9206fe7f427d2e281e4e2a1))
* implement failure capture functionality ([265507c](https://github.com/kovrichard/portable-agent-layer/commit/265507cf2b84a51947808aad63796ba32f7cdba1))
* implement graduation system for principle validation ([ce486f2](https://github.com/kovrichard/portable-agent-layer/commit/ce486f2589036180fe09b4c2b4b04f5bb52895dc))
* implement learning categorization for improved session tracking ([2eb2a76](https://github.com/kovrichard/portable-agent-layer/commit/2eb2a76568d1399cbb8592f22acb1b63c047393d))
* implement logging functionality across hooks ([fe9f726](https://github.com/kovrichard/portable-agent-layer/commit/fe9f726b285cfc37fde396342d4f00bb381b92c9))
* implement structured work tracking and session management ([4f33400](https://github.com/kovrichard/portable-agent-layer/commit/4f3340016e74ba233c4287cde963f7b8860bc03a))
* implement synthesis trigger and recommendations loading for enhanced pattern analysis ([ad6eb42](https://github.com/kovrichard/portable-agent-layer/commit/ad6eb4223c02f8e997074a22f62fefff563a1727))
* implement token usage logging across various handlers for improved usage tracking ([d84a5cd](https://github.com/kovrichard/portable-agent-layer/commit/d84a5cd78e8129c63a38d66e171787f48f980c30))
* implement wisdom capture functionality ([511ae5d](https://github.com/kovrichard/portable-agent-layer/commit/511ae5deec14e430827197e47295776135d9f081)), closes [hi#confidence](https://github.com/hi/issues/confidence)
* implement work learning capture functionality ([0222ee5](https://github.com/kovrichard/portable-agent-layer/commit/0222ee54065b6c59b2c365ad7bc6d204f95c3422))
* improve handoff note extraction with text cleaning utility ([ab5697e](https://github.com/kovrichard/portable-agent-layer/commit/ab5697efbccadaffbeca5620e7138a7e87eb5990))
* introduce AGENTS.md generation and symlink to CLAUDE.md ([6fabe39](https://github.com/kovrichard/portable-agent-layer/commit/6fabe39aa35226ecc91013dd468e336cc0e9dc94))
* introduce biome ([ae19b04](https://github.com/kovrichard/portable-agent-layer/commit/ae19b04a241f47842a538b3c0822470ef6fcc99e))
* introduce entity management system with deduplication and backup functionality ([49ee556](https://github.com/kovrichard/portable-agent-layer/commit/49ee556de3539050af635d4db1910bc2afb9e54a))
* introduce typescript checking ([4ebc191](https://github.com/kovrichard/portable-agent-layer/commit/4ebc191cc194f477460336e6267584b0f7c60e64))
* move install and uninstall scripts under src/cli ([70cc844](https://github.com/kovrichard/portable-agent-layer/commit/70cc844741320f193aaee299aead97abe6035d5b))
* prevent ai editing or deleting protected folders ([79c03ee](https://github.com/kovrichard/portable-agent-layer/commit/79c03ee510ca1a132364ed29b959ae0eb4a9fca3))
* update token cost calculations to include claude code usage ([feaa165](https://github.com/kovrichard/portable-agent-layer/commit/feaa165d2ca7a8ece8c8a2bf0310a3173ec8f461))
