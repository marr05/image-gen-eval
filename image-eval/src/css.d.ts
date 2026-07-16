// Ambient declaration for global-CSS side-effect imports (e.g. `import "./globals.css"`
// in app/layout.tsx). Under tsconfig `moduleResolution: "bundler"`, TypeScript requires a
// module declaration for side-effect imports (TS2882); Next's built-in types cover CSS
// *modules* (`*.module.css`) but not plain global CSS. The bundler handles the actual
// import at build time — this only satisfies the type checker.
declare module "*.css";
