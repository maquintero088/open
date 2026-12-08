import {execFile} from "node:child_process";
import {promisify} from "node:util";

const execFileAsync = promisify(execFile);

const GMAIL_QUERY = "from:jobalerts-noreply@linkedin.com";

async function main() {
  const accountIndex = process.argv[2] ?? "0";
  if (!/^\d+$/.test(accountIndex)) {
    throw new Error("Gmail account index must be a non-negative integer.");
  }
  const gmailSearchUrl =
    `https://mail.google.com/mail/u/${accountIndex}/#search/${encodeURIComponent(GMAIL_QUERY)}`;

  const [command, args] = process.platform === "win32"
    ? ["rundll32.exe", ["url.dll,FileProtocolHandler", gmailSearchUrl]]
    : process.platform === "darwin"
      ? ["open", [gmailSearchUrl]]
      : ["xdg-open", [gmailSearchUrl]];

  await execFileAsync(command, args);
  console.log(
    `Opened Gmail account ${accountIndex} search in your default browser: ${GMAIL_QUERY}`,
  );
}

main().catch((error) => {
  console.error("Could not open the Gmail job-alert search in your browser:", error);
  process.exitCode = 1;
});
