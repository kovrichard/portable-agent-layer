/**
 * Files that hold credentials: dotenv files, SSH and GPG keys, cloud CLI
 * credentials, key stores. The list is fixed in code; a caller may add to it,
 * never take from it.
 */

const ENV_TEMPLATE_SUFFIXES = [".sample", ".example", ".template", ".dist", ".defaults"];

/** Matched whole: `id_*` would catch `id_generator.ts`, `credentials*` a test file. */
const SECRET_FILENAMES = new Set([
  ".npmrc",
  ".netrc",
  "_netrc",
  ".pgpass",
  ".htpasswd",
  ".envrc",
  "credentials",
  "id_rsa",
  "id_dsa",
  "id_ecdsa",
  "id_ecdsa_sk",
  "id_ed25519",
  "id_ed25519_sk",
]);

const SECRET_EXTENSIONS = [
  ".pem",
  ".key",
  ".p12",
  ".pfx",
  ".keystore",
  ".jks",
  ".asc",
  ".gpg",
  ".kdbx",
];

const SECRET_DIRECTORIES = new Set([
  ".ssh",
  ".gnupg",
  ".aws",
  ".docker",
  ".kube",
  ".gcloud",
  ".azure",
]);

/** Files inside a secret directory that hold no secret: host lists, settings, public keys. */
const PUBLIC_FILENAMES = new Set(["known_hosts", "known_hosts.old", "authorized_keys"]);
/** `config` holds settings under these; under `.kube` it carries tokens. */
const SETTINGS_ONLY_DIRS = new Set([".ssh", ".aws"]);

/** A settings file kept beside credentials: no secret in it, but still withheld from logs. */
export function isCredentialSettings(path: string): boolean {
  const segments = segmentsOf(path);

  return segments.at(-1) === "config" && SETTINGS_ONLY_DIRS.has(segments.at(-2) ?? "");
}

const SECRET_DIRECTORY_PAIRS = [
  [".config", "gh"],
  [".config", "gcloud"],
  [".local", "share/keyrings"],
];

function segmentsOf(path: string): string[] {
  return path.split(/[/\\]/).filter(Boolean);
}

function isLiveDotenv(name: string): boolean {
  if (name !== ".env" && !name.startsWith(".env.")) return false;

  return !ENV_TEMPLATE_SUFFIXES.some((suffix) => name.endsWith(suffix));
}

/** A bare `.key` is a property or a jq path, not a file. */
function hasSecretExtension(name: string): boolean {
  const lower = name.toLowerCase();

  return SECRET_EXTENSIONS.some(
    (ext) => lower.endsWith(ext) && lower.length > ext.length
  );
}

const isPublic = (name: string) => PUBLIC_FILENAMES.has(name) || name.endsWith(".pub");

function inSecretDirectory(dirs: string[]): boolean {
  if (dirs.some((dir) => SECRET_DIRECTORIES.has(dir))) return true;

  return SECRET_DIRECTORY_PAIRS.some(([parent, child]) =>
    dirs.some(
      (dir, i) =>
        dir === parent &&
        dirs
          .slice(i + 1)
          .join("/")
          .startsWith(child)
    )
  );
}

/** Does this path name a file that holds credentials? */
export function isSecretPath(path: string): boolean {
  const segments = segmentsOf(path);
  const name = segments.at(-1) ?? "";

  if (isPublic(name)) return false;

  return (
    inSecretDirectory(segments.slice(0, -1)) ||
    isLiveDotenv(name) ||
    SECRET_FILENAMES.has(name) ||
    hasSecretExtension(name)
  );
}
