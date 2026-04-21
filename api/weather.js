module.exports = async (req, res) => {
  const token = process.env.SYNOPTIC_TOKEN;

  if (!token) {
    res.status(500).json({ error: 'Missing SYNOPTIC_TOKEN' });
    return;
  }

  const params = new URLSearchParams({
    stid: 'SJS02',
    token,
    recent: '720',
    vars: 'air_temp,relative_humidity,wind_speed,wind_direction,wind_gust',
    units: 'metric',
    output: 'json',
  });

  try {
    const upstream = await fetch(
      `https://api.synopticdata.com/v2/stations/timeseries?${params}`
    );
    if (!upstream.ok) {
      throw new Error(`Synoptic responded ${upstream.status}`);
    }
    const data = await upstream.json();
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=840');
    res.status(200).json(data);
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
};
