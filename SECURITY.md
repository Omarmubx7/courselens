# Security Policy

## Reporting a vulnerability

Please **do not** open a public issue for a security problem.

Use GitHub's private vulnerability reporting instead: open the repository's **Security** tab and choose **Report a vulnerability**. Include:

- what the problem is and where it is (file and line, if you know),
- steps to reproduce it,
- what an attacker or a careless site could gain from it.

We will acknowledge the report, discuss a fix in private, and credit you in the release notes if you wish.

## What counts as a security problem here

- Any path that reads, stores, logs, or sends cookies, tokens, passwords, or the Moodle session.
- Permissions broader than the university sites listed in `extension/manifest.json`.
- Remote code execution, or remote config that runs code instead of data.
- The local MCP bridge being reachable from anywhere other than `127.0.0.1`, or not requiring the student's approval.
- Code that sends student data to any server.

## Scope

HTU Bridge runs in the student's own browser and on their own machine. There is no project server holding student data.
