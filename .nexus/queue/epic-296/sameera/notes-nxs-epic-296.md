## R1 check against real GitHub (2026-12-12, sameera/raiden #296 and #297)

- Present: GraphQL `parent`, `blockedBy` and `blocking` with `totalCount`, `issueDependenciesSummary` (open and total counts), `subIssuesSummary.completed`.
- Present: REST issue read `type`, `parent_issue_url`, `issue_dependencies_summary`.
- Not checked: what GitHub answers for a parent or blocker the lead cannot read. It needs an account that lacks access to one side.
