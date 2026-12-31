// What `import "server-only"` resolves to under Vitest, through the alias
// in vitest.config.mts. The import gets its meaning from Next's compiler,
// which fails a build that puts a server module into the browser bundle;
// no package of that name is installed for Vitest to find.

export {};
