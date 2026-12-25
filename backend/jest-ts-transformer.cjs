const tsJest = require('ts-jest');

const factory = tsJest.default || tsJest;

function patchImportMeta(result) {
  const replaceMeta = (code) =>
    code
      .replace(
        /\bimport\.meta\.url\b/g,
        'require("url").pathToFileURL(__filename).href',
      )
      .replace(/\bimport\.meta\.dirname\b/g, '__dirname')
      .replace(/\bimport\.meta\.filename\b/g, '__filename');

  if (typeof result === 'string') {
    return replaceMeta(result);
  }
  return {
    ...result,
    code: replaceMeta(result.code),
  };
}

module.exports = {
  createTransformer(transformerConfig) {
    const inner = factory.createTransformer(transformerConfig);
    return {
      canInstrument: inner.canInstrument,
      getCacheKey(sourceText, sourcePath, options) {
        const baseKey = inner.getCacheKey
          ? inner.getCacheKey(sourceText, sourcePath, options)
          : sourceText;
        return `${baseKey}:import-meta-v1`;
      },
      process(sourceText, sourcePath, options) {
        return patchImportMeta(inner.process(sourceText, sourcePath, options));
      },
    };
  },
};
