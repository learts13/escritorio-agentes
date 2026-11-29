// A região de uma cidade brasileira pelo mapa, para o enfeite da fachada (mapa.js) e o chalé do bairro (mundo_bairro.js):
// "litoral", "sertao", "serra" ou null (fora do Brasil, Norte e Centro-Oeste: a arte de sempre).
// Litoral: o "litoral" do mundo.json quando a cidade é conhecida; senão, até 0,3° da linha da costa abaixo (a mesma
// resposta do mundo.json nas 28 capitais e nas 50 médias, test_regiao.js). Sertão: o interior do Nordeste e o norte de Minas.
// Serra: o interior do Sudeste e do Sul. Só conta: não lê nem guarda nada.
"use strict";
const Regiao = (() => {
  // a costa, de Chuí ao Pará, em [lat, lon]
  // (a baía de Babitonga, em Joinville, e o cabo de São Tomé, que deixa Campos no interior, como no mundo.json)
  const COSTA = [[-33.7, -53.4], [-30.0, -50.2], [-27.6, -48.5], [-26.25, -48.68], [-25.5, -48.3], [-24.0, -46.3], [-23.0, -44.3],
    [-22.95, -43.2], [-22.9, -42.0], [-22.4, -41.8], [-22.0, -41.0], [-21.6, -40.95], [-21.0, -40.8], [-20.3, -40.3], [-18.0, -39.6],
    [-16.4, -39.0], [-14.8, -39.0], [-13.0, -38.5], [-10.9, -37.0],
    [-9.7, -35.7], [-8.05, -34.87], [-5.8, -35.2], [-5.0, -37.0], [-3.7, -38.5], [-2.9, -41.5], [-2.5, -44.3], [-0.8, -47.5]];
  function distCosta(lat, lon) {
    let menor = Infinity;
    for (let i = 1; i < COSTA.length; i++) {
      const [ay, ax] = COSTA[i - 1], [by, bx] = COSTA[i], dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((lon - ax) * dx + (lat - ay) * dy) / (dx * dx + dy * dy)));
      menor = Math.min(menor, Math.hypot(lon - ax - t * dx, lat - ay - t * dy));
    }
    return menor;
  }
  function de(lat, lon, litoral) {
    if (typeof lat !== "number" || typeof lon !== "number" || !isFinite(lat) || !isFinite(lon)) return null;
    if (lat > 5.5 || lat < -34 || lon < -74 || lon > -34.5) return null;   // fora do Brasil
    if (typeof litoral === "boolean" ? litoral : distCosta(lat, lon) <= 0.3) return "litoral";
    if (lat > -17 && lon > -46) return "sertao";
    if (lat < -19 && lon > -53) return "serra";
    return null;
  }
  return { de, distCosta };
})();
if (typeof window !== "undefined") window.Regiao = Regiao;
