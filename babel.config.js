module.exports = function (api) {
  api.cache(true);
  // zustand's ESM build uses import.meta, which the web bundle cannot run untransformed.
  return { presets: [['babel-preset-expo', { unstable_transformImportMeta: true }]] };
};
