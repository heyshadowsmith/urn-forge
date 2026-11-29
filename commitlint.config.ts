/**
 * The title of each commit and of each pull request: a Conventional Commits type, a subject that starts in
 * lower case, and at most 72 characters (planning/repo-strictness-plan.md, decision 4). The body and the
 * trailers stay, as each commit of urn-forge has them, so their rules of length are off.
 */
import { RuleConfigSeverity, type UserConfig } from '@commitlint/types';

const config: UserConfig = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'header-max-length': [RuleConfigSeverity.Error, 'always', 72],
    'body-max-line-length': [RuleConfigSeverity.Disabled],
    'footer-max-line-length': [RuleConfigSeverity.Disabled],
  },
};

export default config;
