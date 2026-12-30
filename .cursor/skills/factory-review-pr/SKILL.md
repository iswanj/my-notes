---
name: factory-review-pr
description: Review factory spec or code pull requests against the issue and merged spec. Use when the factory state is spec-review or code-review.
---

# Review a factory pull request

1. Read the issue, the PR diff, and the spec in `docs/specs/` when reviewing code.
2. Check correctness, scope, tests, and acceptance criteria.
3. Post a GitHub review:
   - Request changes for blocking issues, with inline comments where possible.
   - Comment when the work is ready for human review.
4. Include this marker in the review body:

```
<!-- factory-review -->
```

5. Do not merge. Do not treat your comment as the required human approval.
6. Do not rewrite the PR yourself. Send findings back to the authoring agent.
