# Factory prompts

Role prompts are assembled by `scripts/factory/orchestrate.ts`.

Each launch includes:

- the GitHub issue
- the current gate
- the model id from `.factory/config.yml`
- the skills listed for that state

Edit `.factory/config.yml` to change models or skills. Edit `.cursor/skills/` to change how a gate behaves.
