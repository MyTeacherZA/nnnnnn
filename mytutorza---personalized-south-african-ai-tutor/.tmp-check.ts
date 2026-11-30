for (const f of ['./src/components/TutoringAgentTab.tsx', './src/services/cleanText.ts']) {
  new Bun.Transpiler({ loader: 'tsx' }).transformSync(await Bun.file(f).text());
  console.log('OK', f);
}
for (const f of ['./server.ts', './serverFirmamentRules.ts']) {
  new Bun.Transpiler({ loader: 'ts' }).transformSync(await Bun.file(f).text());
  console.log('OK', f);
}
