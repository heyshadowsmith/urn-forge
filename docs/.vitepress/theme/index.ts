import DefaultTheme from 'vitepress/theme';
import FlowCode from './FlowCode.vue';
import FlowManifest from './FlowManifest.vue';
import FlowSnippet from './FlowSnippet.vue';
import ManifestDiff from './ManifestDiff.vue';
import RequestLine from './RequestLine.vue';
import './custom.css';

// The components of the home page: one request, followed section by section into the contract,
// the generated code, the checks and the agent's code.
export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('RequestLine', RequestLine);
    app.component('FlowManifest', FlowManifest);
    app.component('ManifestDiff', ManifestDiff);
    app.component('FlowSnippet', FlowSnippet);
    app.component('FlowCode', FlowCode);
  },
};
