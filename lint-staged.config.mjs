// Pre-commit lint: only the staged files, with the same zero-warning settings as `npm run lint`.
const quote = (files) => files.map((file) => JSON.stringify(file)).join(' ');

export default {
  '*.{js,mjs}': (files) => `eslint --max-warnings 0 --report-unused-disable-directives ${quote(files)}`,
  '*.css': (files) => `stylelint --max-warnings 0 --allow-empty-input ${quote(files)}`,
};
