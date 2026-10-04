/**
 * Gera docs/dicionario-de-dados.md a partir de src/modules/research/export-columns.ts.
 *   npm run docs:data-dictionary -w apps/api
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXPORT_COLUMNS } from '../modules/research/export-columns.js';

const TITLES: Record<string, string> = {
  participantes: 'Participantes',
  revisoes: 'Revisões (log de respostas)',
  sessoes: 'Sessões de estudo',
  cartoes: 'Cartões (perguntas)',
  sus: 'Questionário SUS',
  avaliacoes: 'Avaliação das perguntas por especialistas',
  testes: 'Testes de retenção — tentativas',
  testes_itens: 'Testes de retenção — respostas por item',
  geracoes: 'Gerações de perguntas (LLM)',
};

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, '../../../../docs/dicionario-de-dados.md');

const lines = [
  '# Dicionário de dados das exportações',
  '',
  'Arquivos CSV (UTF-8 com BOM, separador vírgula) baixados em **Painel da pesquisa → Exportar dados**.',
  'Os participantes aparecem apenas pelo código pseudonimizado. Datas estão em UTC (ISO 8601).',
  '',
  '> Gerado automaticamente por `npm run docs:data-dictionary -w apps/api`.',
  '',
];
for (const [dataset, cols] of Object.entries(EXPORT_COLUMNS)) {
  lines.push(`## ${TITLES[dataset] ?? dataset} — \`${dataset}.csv\``, '', '| Coluna | Descrição |', '|---|---|');
  for (const [name, desc] of cols) lines.push(`| \`${name}\` | ${desc} |`);
  lines.push('');
}
fs.writeFileSync(out, lines.join('\n'), 'utf8');
console.log(`Gerado: ${out}`);
