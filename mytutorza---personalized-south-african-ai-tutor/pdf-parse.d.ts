// pdf-parse ships no TypeScript declarations; it is used only inside
// serverPdfIngestion.ts behind defensive runtime checks.
declare module 'pdf-parse' {
  const pdf: any;
  export default pdf;
}
