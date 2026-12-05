# Contributing to uiwwsw.github.io

This is a personal portfolio. The code is not open source: you may read it, but there is no license to copy or reuse the site. Writing and images follow [CONTENT-RIGHTS.md](CONTENT-RIGHTS.md).

Bug reports and small fixes are welcome. By opening a pull request you agree that your change may be used in this site under the same terms.

## Before you start

Small fixes need no issue. For a larger change, open an issue or a draft pull request first so we can agree on the approach before you spend time on it.

## Set up

Use Node.js 20 or newer.

```bash
git clone https://github.com/<your-account>/uiwwsw.github.io.git
cd uiwwsw.github.io
npm ci
```

## Check your change

Run the same checks the pull request runs:

```bash
npm ci
npm test
npm run build
```

## Open a pull request

- Branch from `main` and keep one topic per pull request.
- Say what changed and how you checked it. Add or update tests when behavior changes.
- Pull requests run the checks above and a short public-text check (no secrets or personal paths in added lines). A maintainer reviews and merges.
