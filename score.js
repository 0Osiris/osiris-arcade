const crypto = require('crypto');

const OYUNLAR = ['blok', 'kosu', 'kart', 'yakala'];

module.exports = async (req, res) => {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  const game = req.query.game;
  if (!url || !token) return res.status(503).json({ error: 'Veritabanı bağlı değil' });
  if (!OYUNLAR.includes(game)) return res.status(400).json({ error: 'Bilinmeyen oyun' });

  // IP açık olarak saklanmaz, yalnızca özeti tutulur.
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const id = crypto.createHmac('sha256', token).update(ip).digest('hex').slice(0, 24);

  const redis = async (komut) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(komut),
    });
    if (!r.ok) throw new Error('Redis hatası');
    return (await r.json()).result;
  };

  try {
    if (req.method === 'POST') {
      const score = Number(req.body && req.body.score);
      if (!Number.isInteger(score) || score < 0 || score > 1000000) {
        return res.status(400).json({ error: 'Geçersiz puan' });
      }
      // GT: yalnızca yeni puan daha yüksekse günceller.
      await redis(['ZADD', `osiris:${game}`, 'GT', score, id]);
    }
    const best = Number(await redis(['ZSCORE', `osiris:${game}`, id])) || 0;
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ best });
  } catch (e) {
    res.status(500).json({ error: 'Kayıt yapılamadı' });
  }
};
