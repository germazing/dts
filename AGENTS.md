# Global Guidance

## Agent conduct

* Ask the user when instructions conflict or feel unsafe.
* Sensitive files: never touch `.env`, secrets, infra config, or production data without explicit instruction.
* Verify assumptions before executing commands; call out uncertainties first.
* Ask for clarification when the request is ambiguous, destructive, or risky.
* Summarize intent before performing multi-step fixes so the user can redirect early.
* Cite the source when using documentation; quote exact lines instead of paraphrasing from memory.
* Break work into incremental steps and confirm each step with the smallest relevant check before moving on.

## Terminal safety
- Do not run destructive commands without asking (rm -rf, git reset --hard, database deletes, etc.).
- Never leave the current folder, stay always within current folder or subfolders

## Temporary files
- Create temporary files under the `./tmp` folder
- Preceed files with `yyyy-mm-dd-hh-mm-ss__`.

## Code Constraints
- Build the Backend in NodeJS v24+
- Build the Frontend in ReactJS with HeroUI (https://www.heroui.com/)
- The Frontend must look very modern, must support light and dark mode
- Backend and Frontend must have a linter setup (`eslint` prefered)
- Backend must have initial unit tests written
- Prefer `npm module dependencies` over self-written code

## Git usage
* Keep commits at a reasonable size, create a useful but paraphrased commit message
* Run `lint` and `test` before commiting, if this fails, fix errors first.