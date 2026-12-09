import { esc } from './components.mjs';

const cotas = [['jam-session', 'Jam Session'], ['swing', 'Swing'], ['groove', 'Groove']];
const festivais = [
  ['so-bigs', 'Só Bigs'],
  ['piano-duo', 'Piano Duo'],
  ['savassi-festival', 'Savassi Festival'],
];
const categorias = new Set([...cotas, ...festivais].map(([id]) => id));
const alfabeto = new Intl.Collator('pt-BR');

// Cada registro interno tem { nomePublico, cota, ano, autorizaPublicar, origem }.
// O painel pode fornecer os mesmos registros ao build editorial.
export function prepararMural({ primeiroAno, apoiadores }) {
  if (!Number.isInteger(primeiroAno) || primeiroAno < 2000 || primeiroAno > 9998 || !Array.isArray(apoiadores)) {
    throw new Error('amigos.json: primeiroAno ou apoiadores inválidos');
  }
  const porAno = new Map();
  for (const [index, apoio] of apoiadores.entries()) {
    if (!apoio || !Number.isInteger(apoio.ano) || apoio.ano < primeiroAno || apoio.ano > 9998 ||
        !categorias.has(apoio.cota) || typeof apoio.autorizaPublicar !== 'boolean' ||
        typeof apoio.origem !== 'string' || !apoio.origem.trim() ||
        (apoio.autorizaPublicar && (typeof apoio.nomePublico !== 'string' || !apoio.nomePublico.trim()))) {
      throw new Error(`amigos.json: registro inválido na posição ${index + 1}`);
    }

    if (!porAno.has(apoio.ano)) porAno.set(apoio.ano, new Map());
    const grupos = porAno.get(apoio.ano);
    if (!grupos.has(apoio.cota)) grupos.set(apoio.cota, { nomes: [], anonimos: 0 });
    const grupo = grupos.get(apoio.cota);
    if (apoio.autorizaPublicar) grupo.nomes.push(apoio.nomePublico.trim());
    else grupo.anonimos++;
  }
  for (const grupos of porAno.values()) {
    for (const grupo of grupos.values()) grupo.nomes.sort(alfabeto.compare);
  }
  return { primeiroAno, porAno };
}

function contagem({ nomes, anonimos }, festival = false) {
  const unidade = festival ? 'patrocinador' : 'Amigo';
  const plural = festival ? 'patrocinadores' : 'Amigos';
  const publicos = nomes.length ? `${nomes.length} ${nomes.length === 1 ? unidade : plural}` : '';
  const privados = anonimos ? `${publicos ? 'e mais ' : ''}${anonimos} ${anonimos === 1 ? 'anônimo' : 'anônimos'}` : '';
  return `<p class="mural__contagem">${[publicos, privados].filter(Boolean).join('<br>')}</p>`;
}

function nomesDoGrupo(id, nomes) {
  return nomes.length ? `<ul role="list" class="mural__nomes mural__nomes--${id}">${nomes.map((nome) => `<li>${esc(nome)}</li>`).join('')}</ul>` : '';
}

export function renderMural(grupos) {
  if (!grupos?.size) return '<p class="mural__vazio">Os nomes dos Amigos e patrocinadores serão publicados aqui conforme as autorizações forem recebidas.</p>';
  const linhas = cotas.filter(([id]) => grupos.has(id)).map(([id, titulo]) => {
    const grupo = grupos.get(id);
    return `<div class="mural__cota"><div><h3 class="mural__rotulo">${titulo}</h3>${contagem(grupo)}</div>${nomesDoGrupo(id, grupo.nomes)}</div>`;
  });
  const apoios = festivais.filter(([id]) => grupos.has(id)).map(([id, titulo]) => {
    const grupo = grupos.get(id);
    return `<div><h4 class="t-4">${titulo}</h4>${contagem(grupo, true)}${nomesDoGrupo(id, grupo.nomes)}</div>`;
  });
  if (apoios.length) linhas.push(`<div class="mural__festivais"><h3 class="mural__rotulo">Patrocinadores dos festivais</h3><div class="mural__festivais-grade">${apoios.join('')}</div></div>`);
  return linhas.join('\n');
}
