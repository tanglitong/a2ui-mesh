// @vitest-environment jsdom

// Keep the cross-package lifecycle contract executable from the X0 suite while
// the host package retains direct ownership of its detailed test implementation.
import '../../packages/vue-host-sdk/src/presentation.test.js';
