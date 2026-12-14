// The plain ESM build has the same API as the package root, but does not inject its own CSS.
// We load that CSS ourselves (app/layout.tsx) so the theme overrides in globals.css come after it.
declare module 'sweetalert2/dist/sweetalert2.esm.js' {
  export { default } from 'sweetalert2';
}
