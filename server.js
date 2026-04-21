const express = require('express');
const axios = require('axios');
const cheerio = require('cheerio');
const cors = require('cors');

const app = express();
app.use(express.json());
app.use(cors());

const fs = require('fs');
const path = require('path');
const DB_PATH = path.join(__dirname, 'jogadores.json');

// Funções utilitárias para manipular o arquivo JSON
function lerJogadores() {
  try {
    return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
  } catch (e) {
    return [];
  }
}

function salvarJogadores(jogadores) {
  fs.writeFileSync(DB_PATH, JSON.stringify(jogadores, null, 2));
}

async function atualizarJogadorSalvo(jogador) {
  const dadosAtualizados = await getPlayerData(jogador.id);

  if (!dadosAtualizados.level || !dadosAtualizados.name) {
    return jogador;
  }

  return {
    ...jogador,
    name: dadosAtualizados.name,
    level: dadosAtualizados.level,
    avatar: dadosAtualizados.avatar
  };
}

async function atualizarTodosJogadores() {
  const jogadores = lerJogadores();
  const atualizados = [];

  for (const jogador of jogadores) {
    atualizados.push(await atualizarJogadorSalvo(jogador));
  }

  salvarJogadores(atualizados);
  return atualizados;
}
// Adicionar jogador ao banco (se não existir)
app.post('/add-player', async (req, res) => {
  let { id } = req.body;
  if (!id) return res.status(400).json({ error: 'id é obrigatório' });
  // Permite link completo, id numérico ou username
  let match = String(id).match(/player\/([^/]+)/);
  if (match) id = match[1];
  else id = String(id).trim();
  // Busca dados do jogador
  const { level, name, avatar } = await getPlayerData(id);
  if (!level || !name) return res.status(404).json({ error: 'Jogador não encontrado' });
  let jogadores = lerJogadores();
  if (jogadores.find(j => j.id === id)) return res.status(409).json({ error: 'Jogador já cadastrado' });
  jogadores.push({ id, name, level, avatar });
  salvarJogadores(jogadores);
  res.json({ id, name, level, avatar });
});

// Listar todos os jogadores salvos
app.get('/players-db', (req, res) => {
  res.json(lerJogadores());
});

app.post('/refresh-players', async (req, res) => {
  try {
    const jogadoresAtualizados = await atualizarTodosJogadores();
    res.json({
      ok: true,
      total: jogadoresAtualizados.length,
      players: jogadoresAtualizados
    });
  } catch (e) {
    res.status(500).json({ error: 'Erro ao atualizar jogadores' });
  }
});

// Remover jogador do banco
app.delete('/remove-player/:id', (req, res) => {
  let jogadores = lerJogadores();
  const id = req.params.id;
  const novoBanco = jogadores.filter(j => j.id !== id);
  if (novoBanco.length === jogadores.length) return res.status(404).json({ error: 'Jogador não encontrado' });
  salvarJogadores(novoBanco);
  res.json({ ok: true });
});

// Backend Node.js para buscar o nível de jogadores da Gamersclub por scraping

// Função para buscar o nível, nome e avatar de um jogador pelo ID
async function getPlayerData(id) {
  try {
    const url = `https://gamersclub.com.br/player/${id}`;
    const { data } = await axios.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
      },
    });
    const $ = cheerio.load(data);
    // Tenta buscar o nível em diferentes seletores
    let level = $(".badge-level-value").first().text().trim();
    if (!level) level = $(".badge-level").first().text().trim();
    if (!level) level = $(".PlayerLevel__text").first().text().trim();

    const name = $(".gc-profile-user-name").first().text().trim();
    // Avatar: pega o background-image da div.gc-profile-avatar-img
    let avatar = null;
    const avatarDiv = $(".gc-profile-avatar-img").first();
    if (avatarDiv && avatarDiv.attr("style")) {
      const match = avatarDiv.attr("style").match(/url\(([^)]+)\)/);
      if (match && match[1]) {
        avatar = match[1].replace(/['"]/g, "");
      }
    }
    return { level: level || null, name: name || null, avatar };
  } catch (e) {
    return { level: null, name: null, avatar: null };
  }
}

// Endpoint para buscar níveis de vários jogadores
app.post('/players', async (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids)) return res.status(400).json({ error: 'ids deve ser um array' });

  const results = [];
  for (const id of ids) {
    const { level, name, avatar } = await getPlayerData(id);
    results.push({ id, level, name, avatar });
  }
  res.json(results);
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log('Servidor rodando na porta', PORT);
});
