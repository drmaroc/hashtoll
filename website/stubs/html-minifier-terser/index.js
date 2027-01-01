// SPDX-License-Identifier: Apache-2.0

/**
 * Takes the place of html-minifier-terser (`overrides` in package.json), which has known vulnerabilities and no fixed
 * version. Docusaurus and html-webpack-plugin depend on it, but never call it here: with `future.faster`, Docusaurus
 * minifies with SWC, and html-webpack-plugin serves the development server only, which does not minify. Should that
 * change, the build fails here rather than run the vulnerable code. Remove this once Docusaurus no longer needs it.
 */
exports.minify = () => {
  throw new Error('html-minifier-terser is replaced by a stub in this site: see stubs/html-minifier-terser/index.js.');
};
