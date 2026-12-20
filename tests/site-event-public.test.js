const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');

process.env.EVALUATIONS_DB_PATH = ':memory:';
process.env.ADMIN_PASSWORD = 'test-editorial-password';
process.env.ADMIN_COOKIE_SECRET = 'test-editorial-cookie-secret-for-tests';
const app = require('../app');
const { db } = require('../src/db');
const { monthlyBallForecast, schoolDate } = require('../src/utils/event-calendar.mjs');

async function siteEventAdminSession(origin) {
  const signedIn = await fetch(origin + '/admin/login', {
    method: 'POST',
    body: new URLSearchParams({ password: process.env.ADMIN_PASSWORD }),
    redirect: 'manual',
  });
  assert.equal(signedIn.status, 302);
  const auth = signedIn.headers.getSetCookie();
  assert.ok(auth.length);
  const cookie = auth.map(value => value.split(';')[0]).join('; ');
  const panel = await fetch(origin + '/admin', { headers: { cookie }, redirect: 'manual' });
  assert.equal(panel.status, 200);
  const html = await panel.text();
  const csrfToken = html.match(/"csrfToken":\s*"([^"]+)"/)?.[1] || html.match(/name="_csrf" value="([^"]+)"/)?.[1];
  assert.ok(csrfToken);
  return { cookie, csrfToken };
}

test('agenda e arquivo só exibem eventos publicados e separam as datas', async t => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const date = days => schoolDate(new Date(Date.now() + days * 86_400_000));

  const empty = await fetch(origin + '/eventos/');
  assert.equal(empty.status, 200);
  const emptyHtml = await empty.text();
  assert.match(emptyHtml, /Aguardando confirmação/);
  assert.match(emptyHtml, /Baile mensal da Fênix/);
  assert.ok(emptyHtml.includes(`datetime="${monthlyBallForecast().date}"`));
  assert.doesNotMatch(emptyHtml, /Adicionar ao calendário|calendario\.ics/);
  const insert = db.prepare(`INSERT INTO site_events (id, title, date, time, venue, price, description, note, published)
    VALUES (?, ?, ?, '19:00', 'Salão de teste', 'R$ 30,00', '', '', ?)`);
  insert.run(1, 'Segundo baile', date(9), 1);
  insert.run(2, 'Primeiro baile', date(2), 1);
  insert.run(3, 'Rascunho de baile', date(1), 0);
  insert.run(4, 'Baile passado', date(-1), 1);
  insert.run(5, 'Rascunho antigo', date(-2), 0);
  db.prepare("UPDATE site_events SET price = '30' WHERE id = 2").run();
  const samplePoster = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  db.prepare("UPDATE site_events SET poster_type = 'image/jpeg', poster = ? WHERE id IN (4, 5)").run(samplePoster);

  const home = await fetch(origin + '/').then(response => response.text());
  const heroData = home.match(/id="hero-event-data" type="application\/json">([^<]+)/);
  assert.ok(heroData);
  assert.deepEqual(JSON.parse(heroData[1]).map(event => event.id), [2, 1]);
  assert.doesNotMatch(home, /Rascunho de baile|Baile passado/);

  const agenda = await fetch(origin + '/eventos/');
  assert.equal(agenda.status, 200);
  const html = await agenda.text();
  assert.match(html, /Primeiro baile[\s\S]+Segundo baile/);
  assert.match(html, /id="evento-2"/);
  assert.match(html, /Salão de teste/);
  assert.match(html, /R\$ 30,00/);
  assert.doesNotMatch(html, /Aguardando confirmação|Rascunho de baile|Baile passado|<img class="agenda-event-poster"/);

  const detail = await fetch(origin + '/eventos/2');
  const detailHtml = await detail.text();
  assert.match(detailHtml, /href="\/eventos\/">← Voltar para a agenda/);
  assert.match(detailHtml, /property="og:title" content="Primeiro baile/);
  assert.match(detailHtml, /R\$ 30,00/);
  assert.match(detailHtml, /data-event-countdown/);
  assert.match(detailHtml, /Compartilhar evento/);
  assert.equal((await fetch(origin + '/eventos/3')).status, 404);
  assert.equal((await fetch(origin + '/eventos/5')).status, 404);
  const past = await fetch(origin + '/eventos/4');
  assert.equal(past.status, 200);
  const pastHtml = await past.text();
  assert.match(pastHtml, /Evento anterior/);
  assert.match(pastHtml, /href="\/eventos\/arquivo\/">← Voltar para o arquivo/);
  assert.match(pastHtml, /property="og:image"/);
  assert.doesNotMatch(pastHtml, /Adicionar ao calendário|EventScheduled|data-event-countdown/);
  assert.equal((await fetch(origin + '/eventos/4/calendario.ics')).status, 404);
  assert.equal((await fetch(origin + '/api/site-eventos/4/cartaz')).status, 200);
  assert.equal((await fetch(origin + '/api/site-eventos/5/cartaz')).status, 404);

  const archive = await fetch(origin + '/eventos/arquivo/?ano=' + date(-1).slice(0, 4));
  assert.equal(archive.status, 200);
  const archiveHtml = await archive.text();
  assert.match(archiveHtml, /Baile passado/);
  assert.doesNotMatch(archiveHtml, /Aguardando confirmação|Primeiro baile|Segundo baile|Rascunho antigo/);
  for (const page of [html, detailHtml, archiveHtml]) {
    assert.match(page, /class="fenix-theme-switch event-agenda-theme"/);
    assert.match(page, /href="\/theme-switch\.css/);
  }
  const calendar = await fetch(origin + '/eventos/2/calendario.ics');
  assert.match(calendar.headers.get('content-type'), /text\/calendar/);
  assert.match(await calendar.text(), /SUMMARY:Primeiro baile/);
});

test('Nossa história tem rota pública, conteúdo inicial e atalhos para os álbuns', async t => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(origin + '/nossa-historia/');
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Mais que passos\. <em>Histórias em movimento\.<\/em>/);
  assert.match(html, /Festival de Dança do Aquiry, em 2010/);
  assert.match(html, /Momentos da Fênix/);
  assert.match(html, /href="#momentos"/);
  assert.match(html, /id="marco-aquiry-2010"[\s\S]+id="marco-garatuja-2015"[\s\S]+id="marco-garatuja-2017"[\s\S]+id="marco-camara-2018"[\s\S]+id="marco-1"/);
  assert.match(html, /id="marco-5"[\s\S]+IV Mostra de Danças/);
  assert.match(html, /href="https:\/\/sapl\.riobranco\.ac\.leg\.br\/materia\/982" target="_blank" rel="noopener"/);
  assert.match(html, /28 de setembro como dia da fundação do grupo/);
  assert.match(html, /Setembro Amarelo do Instituto Federal do Acre \(IFAC\)/);
  assert.doesNotMatch(html, /https:\/\/www\.ifac\.edu\.br\//);
  assert.match(html, /Formação e novas possibilidades/);
  assert.match(html, /href="https:\/\/www\.youtube\.com\/watch\?v=gVQhPkqs39s"/);
  assert.match(html, /A dança continua\. E você pode fazer parte dessa história\./);
  assert.match(html, /href="\/#historia"/);
  assert.match(html, /href="\/galeria\/mostra-iii\/"/);
  assert.match(html, /href="\/galeria\/mostra-iv\/"/);
});

test('o arquivo pagina os eventos públicos em ordem decrescente e reflete retiradas de publicação', async t => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const insert = db.prepare(`INSERT INTO site_events (title, date, time, venue, price, description, note, published)
    VALUES (?, ?, '20:00', 'Salão de teste', '', '', '', 1)`);
  for (let day = 1; day <= 12; day++) insert.run(`Arquivo teste ${day}`, `2021-06-${String(day).padStart(2, '0')}`);

  const first = await fetch(origin + '/eventos/arquivo/?ano=2021').then(response => response.text());
  assert.match(first, /Arquivo teste 12[\s\S]+Arquivo teste 3/);
  assert.doesNotMatch(first, /Arquivo teste [12]</);
  assert.match(first, /Página 1 de 2/);
  const second = await fetch(origin + '/eventos/arquivo/?ano=2021&pagina=2').then(response => response.text());
  assert.match(second, /Arquivo teste 2[\s\S]+Arquivo teste 1/);
  assert.match(second, /Página 2 de 2/);

  const { id } = db.prepare('SELECT id FROM site_events WHERE title = ?').get('Arquivo teste 12');
  db.prepare('UPDATE site_events SET published = 0 WHERE id = ?').run(id);
  assert.equal((await fetch(origin + '/eventos/' + id)).status, 404);
  const refreshed = await fetch(origin + '/eventos/arquivo/?ano=2021').then(response => response.text());
  assert.doesNotMatch(refreshed, /Arquivo teste 12/);
});

test('central administrativa filtra registros antes de paginar e mantém o arquivo privado', async t => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port;
  const endpoint = url + '/admin/site-eventos';
  const { cookie } = await siteEventAdminSession(url);
  const guest = await fetch(endpoint + '?visao=arquivo', { redirect: 'manual' });
  assert.equal(guest.status, 302);

  const insert = db.prepare("INSERT INTO site_events (title, date, time, venue, price, note, description, published) VALUES (?, ?, '', ?, '', '', '', ?)");
  for (let day = 1; day <= 12; day += 1) {
    insert.run('Apresentação histórica ' + day, '2020-07-' + String(day).padStart(2, '0'), 'Salão de Dança', 0);
  }
  insert.run('Apresentação histórica publicada', '2020-07-28', 'Salão de Dança', 1);
  insert.run('Apresentação em ano diferente', '2019-07-20', 'Salão de Dança', 0);

  const response = await fetch(endpoint + '?visao=arquivo&ano=2020&situacao=rascunho&busca=salao+de+danca&pagina=2', { headers: { cookie } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const list = await response.json();
  assert.equal(list.total, 12);
  assert.equal(list.page, 2);
  assert.equal(list.totalPages, 2);
  assert.equal(list.counts.arquivo >= list.total, true);
  assert.ok(list.years.includes('2020'));
  assert.deepEqual(list.events.map(event => event.title), ['Apresentação histórica 2', 'Apresentação histórica 1']);
});

test('salva e remove cartaz com revisão e CSRF sem divulgar o rascunho', async t => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port;
  const endpoint = url + '/admin/site-eventos';
  const { cookie, csrfToken } = await siteEventAdminSession(url);
  const fields = { title: 'Evento privado de teste', date: '2020-01-12', time: '19:00', venue: 'Salão de teste', price: '30', intent: 'draft' };
  const form = (values = {}) => {
    const data = new FormData();
    for (const [key, value] of Object.entries({ ...fields, ...values })) data.set(key, value);
    return data;
  };
  const post = (body, token = csrfToken) => fetch(endpoint, {
    method: 'POST', body, headers: { cookie, 'X-CSRF-Token': token, Accept: 'application/json' },
  });
  assert.equal((await post(form(), '')).status, 403);
  const invalid = form();
  invalid.set('poster', new File(['conteúdo inválido'], 'cartaz.png', { type: 'image/png' }));
  assert.equal((await post(invalid)).status, 400);
  const tooLarge = form();
  tooLarge.set('poster', new File([Buffer.alloc(5 * 1024 * 1024 + 1)], 'cartaz.png', { type: 'image/png' }));
  assert.equal((await post(tooLarge)).status, 413);

  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jcV0AAAAASUVORK5CYII=', 'base64');
  const draft = form();
  draft.set('poster', new File([png], 'cartaz.png', { type: 'image/png' }));
  const createdResponse = await post(draft);
  assert.equal(createdResponse.status, 200);
  const { id, event } = await createdResponse.json();
  assert.equal(event.price, 'R$ 30,00');
  assert.equal(event.posterType, 'image/png');
  assert.equal(event.posterBytes, png.length);
  assert.equal((await fetch(url + '/api/site-eventos/' + id + '/cartaz')).status, 404);
  const privatePoster = await fetch(endpoint + '/' + id + '/cartaz', { headers: { cookie } });
  assert.equal(privatePoster.status, 200);
  assert.equal(privatePoster.headers.get('cache-control'), 'private, no-store');
  assert.equal((await post(form({ id, revision: event.revision, intent: 'publish' }))).status, 400);

  const removal = await post(form({ id, revision: event.revision, removePoster: '1' }));
  assert.equal(removal.status, 200);
  assert.equal((await removal.json()).event.hasPoster, 0);
  assert.equal((await post(form({ id, revision: event.revision, removePoster: '1' }))).status, 409);
  assert.equal((await fetch(endpoint + '/' + id + '/cartaz', { headers: { cookie } })).status, 404);
});
