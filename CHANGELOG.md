> 🇺🇸 English | [🇧🇷 Português (Brasil)](./CHANGELOG.pt-BR.md)

# Changelog

All notable changes to this project are listed here, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Since 1.1.0, versions follow [SemVer](https://semver.org/); older entries are dated milestones.

## Unreleased

## 3.2.0 · 2026-12-16 · A building for every project

### City and missions
- **Open Cidade** in the office. Every project gets a building that grows with deliveries. Pick its facade, enter the room and select portraits to bring the team together.
- **Plan a mission** with a team and dependencies. Transfer work between buildings and replay its journey.
- **Continue on another device** with the same account on the same floor. City syncs projects, missions and replies. The plan is private.
- **Schedule a submission** to MausBot or OpenBot through the [local bridge](./ponte/README.md#10-conversar-com-o-mausbot-e-enviar-tarefas-ao-openbot). Review and authorize each mission. Keep the office visible on the computer running the bridge. Submissions may use credits. Verify the result before marking a delivery complete.

### Office and World
- **Ver fachada** in the map menu takes you to the street. Select the glass door to visit reception. Display windows reflect room lighting, monitors show activity types and agents change expression.
- **Decorar** combines floors, walls and lighting in four styles, Corporativo, Cyberpunk, Retrô and Natureza. Filter furniture by category and undo a whole combination in one step.
- **World** takes you from the globe to the office neighborhood. In the office, the minimap and room strip help you find people and pending requests.

### TV and replay
- **Assistir** alternates between a wide view, rooms and individual agents. Optional music responds to the time of day and typing activity.
- **Rever dia** on mobile or **Time-lapse do dia** on the map lets you pause and scrub through the day. Frames stay in this browser, separated by account and floor. Presentation mode stops recording and closes the replay.

### Fixed
- **Ver tudo** fits the entire floor on narrow screens. The camera completes vertical moves and respects reduced motion.

## 3.1.0 · 2026-12-16 · Bridge quotas and local meeting history

### Added
- **Bridge quotas and live usage bar:** the local bridge now enforces default sliding-window and daily quotas for bot actions and AI debates (`6/min` and `60/day` sends, `6/hour` and `20/day` debates, `30/min` queries), customizable via `cotas` in `acoes-bots.json`. The **Debate** and **Bot actions** dialogs show live bridge usage (`bots_cotas`).
- **Explicit debate cancellation:** cancel an active debate directly from the dialog (**Interromper**), from the floating map bar (**Cancelar**), or release a room held by another tab (**Liberar sala**) via `bots_cancelar_debate`; closing the WebSocket also cancels the debate on the bridge automatically.
- **Local meeting history and Markdown export:** **Mesa de agentes** can save up to 10 minutes snapshots per floor in the browser (`localStorage`), reopen or delete them, and export minutes as Markdown (`.md`) alongside `.txt`. Signing out or ending the session (`acesso:descartar`) wipes all saved meeting history across floors.

### Security
- **MausBot scope checks:** the bridge rejects wide-scope key prefixes statically (`sk-`, `AIza`, `ghp_`, `github_pat_`, in addition to `omb_sess_`, `dmf_`, `whsec_`) and introspects `GET /api/auth/session` before the first MausBot send to refuse `session`, `admin`/`owner`, or `actsAsMe` credentials.
- **CLI debate isolation:** official CLI engines (`claude`, `codex`, `agy`) run in an empty temporary directory with secret environment variables stripped, tool execution disabled, and untrusted debate prompts wrapped in `<pauta_equipe>...</pauta_equipe>` tags.
- **Bridge trust model documented:** [`ponte/README.md`](./ponte/README.md#acoes-bots) now explicitly describes the local bridge token as a full local-machine write credential for configured origins and destinations.

## 3.0.0 · 2026-12-12 · Five sources and a meeting table

### Your team on the map
- **agentes.chat, Maestri and Tucano** keep their place in the office. Follow requests, visit each workspace and meet the toucans in the Nest. Approvals for agentes.chat and Tucano stay in their original apps.
- **MausBot** gets mice with green scarves. Send a question, check its status and bring the reply to the table.
- **OpenBot** gets copper robots. Review and send a task to a configured routine. The receipt confirms delivery. Check the queue for execution status.

### Meetings and decisions
- **Mesa de agentes** opens from Meetings or the map menu. Lia organizes the minutes and Bento flags missing owners, overdue tasks and scheduling conflicts. Local review requires no AI or bot installation.
- **Ver no mapa** follows a three- or five-turn debate in the meeting room. Return to the summary and choose what to save. Download the minutes before exiting or switching floors. The meeting stays in this tab. Switching to presentation mode also closes the meeting.

### Connections and costs
- **Local bridge** separates read access from sending. Update the bridge and configure the origin, destinations and credentials on your computer. Mirroring does not forward debates.
- **One engine per character** with local Ollama or an optional external profile. Preview with `ponte debate` and save with `--aplicar`. Official clients include Codex, Claude Code and Antigravity. OpenAI, Gemini, MiniMax and OpenCode Go use API keys on the bridge.
- **Before sending**, check the engines and billing. External debates may share the question and earlier turns across providers. Bot actions can also incur charges. See the [bridge guide](./ponte/README.md#debate).

## 2.7.0 · 2026-12-10 · Refreshed ground floor and pending items on the map

Changes in [PR #69](https://github.com/HelbertMoura/escritorio-agentes/pull/69).

### Changed
- **Refreshed ground floor:** the reception, building front and street have new pixel art. The entrance is clear of the lamppost, and the lighting changes between day and night.
- **Pending items on the map:** the shortcut shows the full **Pendências** (pending items) label on mobile. Filter the floor's queue by source and type. **Próxima pendência** (next pending item) highlights the item on the map and opens its details.

### Fixed
- **Mirrored pending items by floor:** switching floors clears the previous floor's data from the queue. The app discards late mirror responses from a previous visit.

## 2.6.0 · 2026-12-06 · Proximity voice and office themes

Commits: [`v2.5.1...main`](https://github.com/HelbertMoura/escritorio-agentes/compare/v2.5.1...main).

### Added
- **Proximity voice:** anyone with an account can talk on the map, with peer-to-peer audio between browsers (the server only introduces one to the other, in memory, with no disk and no log). Volume fades with distance, the bubble and the "falando" (speaking) text show who is transmitting, and the sound panel has the **Falar** (talk) button, mute and the voice volume. HTTPS only; optional TURN under **Personalizar > Voz por proximidade**; one account uses voice in one tab or device at a time.
- **Office theme:** the art of the map, construction mode and the visitor screen (furniture, floors, walls and decorations) can be swapped per installation, without touching the repository's default theme. Whoever runs the building picks one under **Personalizar > Tema do escritório**; the list shows each theme's license and piece count, and the page reloads with the new art. The choice lives in `dados/tema.json` and the themes in `dados/temas/<name>/`; with no choice the default theme applies, and a theme with an invalid file is refused. `python ferramentas/montar_tema.py <PNG folder> --nome minha-empresa --licenca "arte da empresa"` builds your own theme.
- **Per-floor theme:** on an extra floor, the same section becomes **Tema deste andar** (this floor's theme): whoever runs the floor (or the building) picks its theme, saved in `dados/andares/<id>/tema.json`, and **Seguir o prédio** (follow the building) deletes that choice so the floor goes back to the building's theme. There is a single theme library. On the map, switching floors swaps the art without reloading the page; if the floor's atlas fails to load, the switch rolls back. An extra floor's atlas is only served to whoever has a session and access to that floor, and a choice that no longer works (theme deleted or invalid atlas) breaks nothing: the floor follows the building and the screen says so.
- **Android app on Google Play:** the Firmópolis app is available on Google Play: the same site in full screen (Trusted Web Activity), with the office's notifications delivered as app notifications. The site's **Baixe o app** (get the app) section swapped "awaiting review" for the **Baixar no Google Play** (get it on Google Play) button.

### Fixed
- **Personalizar from the menu:** opening Personalizar from the menu or from a link with `#personalizar` shows the **Tema**, **Andares** and **Membros** blocks again. Changing the `#` started a new session check that covered the screen and aborted requests in flight; it is no longer started on that change, and a read interrupted by the session cover runs again once the cover lifts.

## 2.5.1 · 2026-11-29 · Guides for every source

Release [`v2.5.1`](https://github.com/HelbertMoura/escritorio-agentes/releases/tag/v2.5.1). Commits: [`v2.5.0...v2.5.1`](https://github.com/HelbertMoura/escritorio-agentes/compare/v2.5.0...v2.5.1).

### Added
- **Demo account:** created only from the server command line (`escritorio.py demo criar <user>`), it signs in with a username and password and sees only the preview's fictional data, under the **Modo demonstração · dados fictícios** (demo mode, fictional data) banner. Every route outside its list answers 403 and no write leaves the server. Built for the Google Play review.

### Changed
- **Site:** the World floor shows all 90 cities as single pixel art scenes (27 state capitals plus Mateus Leme, 50 mid-sized cities and 12 abroad), with new recordings of the globe, Brazil and nine cities, including Recife, Tokyo and Caruaru at São João, plus descriptive alt text on every switch. The office, waiting-for-you and Ninho shots come from the current preview, with fictional felt critters, little terminals, little toucans and little humans, and the Recife and Foz do Iguaçu festivals use the new scenes. The board lists the session lock, and **Get the app** has pixel buttons: **Google Play · awaiting review** (it becomes **Get it on Google Play** once the app is out) and **App Store · coming soon**.
- **Agent sources in the setup wizard:** step 1 is now **De onde vêm os seus agentes?** (where do your agents come from?), with one card per source (agentes.chat, local bridge and Tucano; MausBot and OpenBot coming soon), each source's status and a short guide with copyable commands. The bridge token is pasted right there. Turn on one, several or none.
- **Bar only with no source:** the bar above the map shows up only when no source is on, with **Conectar uma fonte** (connect a source). With the bridge on, a disconnected agentes.chat raises no alert; its status lives in **Personalizar > Fontes de agentes**, with a low-key **Reconnect**.
- **Optional `AGENTES_ORG`:** `instalar.sh`, `docker-compose.yml` and the server start without it. agentes.chat shows as unavailable (no Connect, no shortcuts, one log line at startup) and the office runs on the local bridge and Tucano. When set, it still has to be a valid id.
- **Help:** the texts no longer treat agentes.chat as the only source and point to the source guides.

## 2.5.0 · 2026-11-29 · Little toucan replies and session lock

Release [`v2.5.0`](https://github.com/HelbertMoura/escritorio-agentes/releases/tag/v2.5.0). Commits: [`v2.4.0...v2.5.0`](https://github.com/HelbertMoura/escritorio-agentes/compare/v2.4.0...v2.5.0).

### Added
- **Reply to little toucans:** enable optional replies with a **Falar** (Talk) key from Tucano to answer their questions in the private conversation from Firmópolis. **Aprovar no Tucano** (Approve in Tucano) opens Tucano for approval.
- **Session lock:** in **Customize → Access**, register the device and choose **Immediately**, **1**, **5**, **15** or **30 minutes**. Unlock with the device's fingerprint, face or PIN, or your Firmópolis password.
- **Provider guide:** [docs/provedores.md](./docs/provedores.md) explains how to add agent sources to the bridge and how optional Tucano replies work.

### Changed
- **Website:** little toucans now appear on the streets and in **Quem mora aqui** (Meet the residents). **Fale com a gente** (Get in touch) brings the contact channels together. MausBot and OpenBot are coming soon.
- **Android app 1.1.0:** adaptive icon and a new opening screen with all four Firmópolis families: little critters, terminals, toucans and people.

### Fixed
- A session that locks or ends during password confirmation receives the corresponding access response without logging a rejected password.

### Thanks
- Thanks to **agentes.chat**, **Maestri** and **Tucano** for the tools we use every day.

## 2.4.0 · 2026-11-28 · Festivals around the world and the little toucans

Release [`v2.4.0`](https://github.com/HelbertMoura/escritorio-agentes/releases/tag/v2.4.0). Commits: [`v2.3.0...v2.4.0`](https://github.com/HelbertMoura/escritorio-agentes/compare/v2.3.0...v2.4.0).

### Added
- **Regional and international festivals:** besides the national holidays, every city in the World now celebrates its own festivals, with its own piece on the square or on the scene's stage: the Festa de Iemanjá in Salvador, São João in Caruaru, Campina Grande and Mossoró, Bumba-meu-boi in São Luís, the Garantido and Caprichoso oxen of the Parintins Festival in Manaus, the Semana Farroupilha in the South, the Círio de Nazaré with its carriage in Belém, Oktoberfest in Blumenau and the National Grape Festival in Caxias do Sul. The 12 cities abroad follow their own country's festivals: the Santos Populares in Lisbon, the independence days of Angola, Mozambique, Argentina, Uruguay, Mexico and the United States, the Fiestas Patrias in Santiago, Día de Muertos with the altar in Mexico City, Bonfire Night in London, Bastille Day in Paris, Three Kings' Day and San Isidro in Madrid, and Hanami (with the cherry trees) and Tanabata in Tokyo.
- **Little toucans:** if you use [Tucano](https://tucano.sh), its agents show up in the office as little toucans, in the Ninho room, through the local bridge. They walk around the building, wear a vest in their department's color, open a laptop while working, raise a wing and get a "!" when they wait for your approval, look around with a "?" when they have a question, and the boss wears a crown. It is read-only: approvals happen in Tucano itself. It stays off until you turn it on with `ponte setup --tucano`, which only accepts a Read-level key and keeps it in a file only you can read.
- **Android app:** Firmópolis is coming soon to Google Play: the same site in full screen (Trusted Web Activity), with the office's push notifications delivered as app notifications. You can delete your own account inside the app (**Personalizar → Acesso → Excluir a sua conta**), and the site gained public [privacy](https://escritorio.devmaniacs.com.br/privacidade) and [account deletion](https://escritorio.devmaniacs.com.br/excluir-conta) pages. A floor's last admin cannot be deleted or removed until there is another one.
- **Life in the rooms and on the street:** the meeting-room TV plays a slideshow, the bathroom tap drips and its light turns on when someone walks in, the water cooler bubbles, the "OPEN" sign blinks in the last half hour of the workday, the sun's shadow turns with the hour on the sidewalk, and street lamps, headlights and the neighborhood windows light up in pixel steps at night.
- **Every city looks like itself:** the building facade gets each floor's material and a pot with the region's plant, the neighborhood chalet changes with the coast, the backlands or the mountains, and photo mode gained the **Postcard**: the photo on a paper card with "Greetings from" and the city, a stamp with the region's landscape and a date postmark.
- **More polish to the touch:** the selection ring is pixel art and blinks in two beats, the agent card slides up in steps, there is an optional short beep on tap, the World curtain closes and opens in steps, confetti pops from the desk when a task is done, and the room blinks amber while it waits for your approval.
- **Website:** the Tucano floor with the little toucans, the calendar with the festivals of the 90 cities, the **Get the app** section ("Coming soon to Google Play" until the app is out, and an iPhone app coming soon) and Tucano in the thank-you strip.
- **Christmas in all 90 scenes:** every city scene now carries the `festa` field: light strings across streets (87 scenes), twinkle lights tracing landmarks and facades (all 90) and a fireworks sky for New Year's Eve (81). Twenty cities get a stage off the square for the big piece (the tree at Christmas, the float at Carnival, the New Year stage), among them Rio de Janeiro, Madrid, Salvador and Curitiba. London and Paris join New York with falling snow on Christmas. In Foz do Iguaçu and Londrina, whose squares have no bunting line, Carnival shows up on the stage and in the air.
- **Christmas pilot (Recife, Manaus, Blumenau and New York):** the four scenes get the `festa` field. In Recife, light strings cross Rua do Bom Jesus, twinkle lights trace the eaves of the old houses and the New Year fireworks rise over the Capibaribe. In Manaus, strings run from lamppost to lamppost and lights outline the roof and dome of Teatro Amazonas. In Blumenau, the tree moves from the tiny square to a stage on the riverside lawn, and the half-timbered gables get lights. In New York there are strings across the avenues next to the Empire State, lights on its crown, fireworks over the harbor and snow as flakes only. Settled snow was removed because it also painted facades and roofs that share the sidewalk colors. Recife's string now hangs over the pavement instead of in front of the doors. Strings and wires are painted once and then copied, which cuts about a third of the draw calls per frame.
- **Holidays per city (core):** in the World page each city now follows the day's holiday in its own time zone (New Year's Eve reaches Tokyo before it reaches Acre), with room for regional and foreign holidays, which are not in yet. On the globe, cities celebrating get a marker, Christmas brings a sleigh across the moon, New Year's Eve sets off fireworks over cities at night and Halloween tints the moon, and the globe text now names the day's holiday. Scenes accept the optional `festa` field (wires across streets, facade outlines, a stage and a fireworks sky), checked by the new A10 rule of `montar_cenas.py`. With "reduce motion" nothing moves.
- **Full scenes for Imperatriz, Marília, Presidente Prudente, São Carlos, Criciúma, Guaratinguetá and Mossoró:** seven more cities get the single pixel-art scene: Imperatriz's white church on its palm square, Marília's gothic cathedral facing a tree-lined square, Presidente Prudente's domed cathedral on a stone forecourt, São Carlos' twin-towered cathedral, Criciúma's onion-domed cathedral, Guaratinguetá's Santo Antônio cathedral and Mossoró's Santa Luzia cathedral among palms. Each has the office entrance, pedestrians, a car, a square for the holidays and night lights where the art has lamp posts. In Presidente Prudente, Criciúma and Mossoró the church forecourt only fits the small holiday shapes, and Carnival shows up through the bunting line.
- **Full scenes for Petrolina, Uberaba, Cascavel, Governador Valadares, Santa Maria, Caruaru, Ilhéus and Santarém:** eight more cities are now drawn as a single pixel-art scene: the Petrolina Cathedral and the São Francisco River, the Uberaba Cathedral with the cattle fair, the Cascavel Cathedral and the park lake, Ibituruna Peak, the Santa Maria Cathedral and its square, Caruaru's Pátio do Forró, São Sebastião Cathedral in Ilhéus and the Santarém mother church on the Tapajós waterfront. Each has the office entrance, pedestrians, a car, a square for the holidays and lights at night where the art has street lamps.
- **Full scenes for Taubaté, Campos, Caxias do Sul, São José do Rio Preto, Piracicaba, Bauru, Montes Claros, Maringá, Itajaí and Pelotas:** ten more cities are now drawn as a single pixel-art scene: Taubaté's cathedral with the small chapel on its square, Campos' twin-towered church among palm trees, Caxias' church on the square of diagonal streets, Rio Preto's cathedral and reservoir, Piracicaba's brick mansion and river, Bauru's railway station, Montes Claros' main church with its orange-tree square, Maringá's cone-shaped cathedral, Itajaí's port cranes and main church, and Pelotas' clock tower among the eclectic mansions. Each has an entrance, sidewalks, a car loop, lights on the street lamps and a square that holds the holiday pieces without touching a facade, tree or monument.
- **Full scenes for Sorocaba, Ribeirão Preto, Londrina, Jundiaí, Feira de Santana, Juiz de Fora, Volta Redonda, Foz do Iguaçu, Campina Grande and Ipatinga:** ten more cities are now drawn as a single pixel-art scene: the Sorocaba Cathedral with the twin-chimney factory, Theatro Pedro II, the Londrina Cathedral on its red-earth square, the Desterro Cathedral, the Feira de Santana open-air market, the Christ of Morro do Imperador, the Volta Redonda steel mill, the Iguaçu Falls and the obelisk square, Parque do Povo and Parque Ipanema. Each has the office entrance, pedestrians, a car, a square for the holidays and lights at night where the art has street lamps.
- **Full scenes for Rio Branco, Maceió, Macapá, Fortaleza, Brasília, Vitória, Goiânia, São Luís, Cuiabá and Campo Grande:** ten more cities are now drawn as a single pixel-art scene: the Rio Branco Palace, the Maceió seafront with its rafts, the São José Fortress, the Fortaleza Cathedral, the National Congress, the hilltop churches of Vitória, the Bandeirante statue on the Goiânia roundabout, the tiled mansions of São Luís, the Rosário Church in Cuiabá and the Campo Grande Obelisk. Each has the office entrance, pedestrians, a car, a square for the holidays and lights at night where the art has street lamps.
- **Full scenes for São Paulo, Aracaju, Palmas, Lisbon, Luanda, Maputo, Buenos Aires, Montevideo, Santiago and Mexico City:** ten more cities are now drawn as a single pixel-art scene: MASP, the Arcos da Orla, the Araguaia Palace, Belém Tower, the São Miguel Fortress, the Maputo Cathedral, the Obelisk, Palacio Salvo, the Plaza de Armas and the Palace of Fine Arts. Each has the office entrance, pedestrians, a car, a square for the holidays and lights at night where the art has street lamps.
- **Full scenes for Manaus, Belo Horizonte, Salvador and Mateus Leme:** the four cities are now drawn as a single pixel-art scene, like Recife: the Amazon Theatre and the Rio Negro port, the Pampulha church with its lake and the Serra do Curral, the Lacerda Elevator with the Pelourinho churches and the bay, and the main church on its stone churchyard. Each has the office entrance by click, tap or keyboard, pedestrians on the sidewalks, a car on the street, a square for the holidays and lights at night. If the image does not arrive or does not match, the city falls back to the previous map and tries again on the next visit.
- **Full scenes for Ponta Grossa, Limeira, Petrópolis, Crato and Cabo Frio:** five more cities get the single pixel art scene: the Sant'Ana Cathedral in the middle of the Ponta Grossa square, Limeira's Gothic-towered, domed cathedral among palm trees, the Imperial Palace and the cathedral in Petrópolis, Crato's white church at the foot of the Araripe plateau and the São Mateus Fort with the Cabo Frio beach. Each one has the office entrance, pedestrians on the sidewalks, a car on the street, a square for the holidays (in Limeira, Petrópolis and Cabo Frio with the small shapes where the art does not fit), bunting where the carnival float does not fit and lights at night on the drawn lamp posts (Cabo Frio has no lamp posts, so it stays unlit). In Blumenau, the bunting moved off the river onto the lawn.
- **Full scenes for Itu, Anápolis, Vitória da Conquista, Franca and Blumenau:** five more cities get the single pixel art scene: the giant clock in Itu's square with the Candelária church, the Bom Jesus Cathedral on its stone square in Anápolis, the Vitória da Conquista cathedral with its stone forecourt, Franca's twin-spired cathedral and Blumenau's half-timbered houses with the river and the hillside lawn. Each one has the office entrance, pedestrians on the sidewalks, a car on the street, a square for the holidays (in Itu with the small shapes, since the clock square is full of drawn people), bunting where the carnival float does not fit and lights at night on the lamp heads.
- **Full scenes for New York, London, Paris, Madrid, Tokyo, Campinas, Santos, Joinville, São José dos Campos and Uberlândia:** ten more cities get the single pixel art scene: the Empire State with a Manhattan park, Westminster and Big Ben, the Eiffel Tower on the Champ de Mars, the Plaza Mayor fountain, a temple pagoda with its red torii, the cathedral forecourt with palm trees, the clock tower building, the half-timbered houses around a garden courtyard, the lake parks and the downtown gardens. Each one has the office entrance, pedestrians on the sidewalks, a car on the street, a square for the holidays and, where the art has lamp posts, lights at night.
- **Full scenes for Belém, João Pessoa, Curitiba, Teresina, Rio de Janeiro, Natal, Porto Alegre, Porto Velho, Boa Vista and Florianópolis:** ten more cities get the single pixel art scene: the Ver-o-Peso towers, the Cabo Branco lighthouse, the Botanical Garden greenhouse, the cable-stayed bridge, Christ the Redeemer with Copacabana, the Reis Magos star fort, the palace in downtown Porto Alegre, the Three Water Tanks, the Prospector Monument on the Civic Center roundabout and the Hercílio Luz bridge. Each one has the office entrance, pedestrians on the sidewalks, a car on the street (circling the roundabout in Boa Vista), a square for the holidays and, where the art has lamp posts, lights at night.
- **City scenes and authoring tool:** Recife is now read from a per-city scene format (`static/mundo/cenas/`, same pixels in a smaller file), and `ferramentas/montar_cenas.py` imports the art, helps trace sidewalks and the car loop, checks the geometry against the art colours and generates the manifest.
- **Kitchen and team arrivals:** the kitchen gains an L-shaped counter and a warm window during business hours. The counter return leaves room for furniture already placed by a custom floor plan. When you see the office open, agents already coming in from the street get a greeting at reception and light their rooms on arrival. The scene lasts up to 35 seconds and respects motion preferences and viewing modes.
- **Build mode on phones:** floor admins can open the editor from Customize. Duplicate catalogue decorations with mirroring where supported, and nudge selected furniture in four directions by 8 or 1 px. Copies use the existing floor plan limits and save workflow.
- **Living building and room summaries:** the facade now exposes its windows and lights them discreetly from the real aggregate of each ground-floor room (day and night), while interior window glass picks up the same room light; the Dev room gains a monitor wall. Tapping, clicking or using the keyboard on a room door or plaque opens a compact summary (a 40dvh sheet on phones, with close and focus return) with the people currently there, the team function and desk count, the existing reception queue with its hide option, and the next meeting from the existing agenda with its already-authorised join link. The existing side room list also offers a summary button, so a room outside the map viewport stays reachable by keyboard. TV, photo and presentation modes keep it hidden.
- **Two-stage delivery and a porter's greeting:** the strike delivery now arrives at the reception counter first and only then reaches the common room, with a discreet arrival ring at the counter and a brief nod from the porter; the current room lighting already follows real occupancy, and the kitchen still reuses the existing mug and cleaning micro-scene without moving anyone who is working. No work event is invented.
- **Life and the rhythm of the day:** the front desk (reception) lights up during the floor's business hours and stays discreet outside them, with a short fade in live view and the current state shown immediately on load or floor change; desks in use and the pending-items shortcut stay the same, and nothing changes under reduced motion, a hidden tab or a simulated time.
- **Neighbourhood with the door in focus:** in the firm's neighbourhood, the enter button and the chalet door get extra emphasis (a pixel arrow, static under reduced motion) and a secondary **Meu escritório** link leads to the normal entry; the visit and invite path stays the same, and none of it appears in TV mode.
- **Reception on the map:** the front desk now has an amber **Esperando você** shortcut that shows the number of pending items and opens a collapsible list, closed by default, with the same agents and terminals as the widget below the map; each item takes you to the agent or terminal where it is now and opens its card. The shortcut closes with the button or Esc, returns focus to the trigger, and is hidden in TV mode, photo mode and presentation mode; the camera menu hides and restores it per browser, and the Approvals route stays in the menu. No reading never becomes zero: failure and loading have their own text.
- **Entry point for Maestri users:** the site has a shortcut in the hero and in the terminals section ("Already use Maestri? See your workspaces in Firmópolis"), and the READMEs have a quick guide with the official link. With the local bridge, each Maestri workspace in use gets an automatic room and its terminals appear on the map; the rooms are display-only and observation is read-only, with no model call and no tokens spent. **Permitir** (allow) and **Negar** (deny) work on Claude Code, Codex and OpenCode terminals; the **Responder** (answer) field only appears when the wait accepts free text (Maestri and OpenCode), and deciding remotely remains optional (`--decidir-remoto`). Installation still requires `AGENTES_ORG`: there is no Maestri-only mode, and that still depends on an evaluation.
- **Go tests for the bridge in CI:** every PR runs `go test ./...` in `ponte/`, with the Go version read from `go.mod`, without the tests that require the agents installed (`PONTE_TESTE_*`) or network. Image publishing remains restricted to pushes to `main`.
- **Video news on the What's new page:** the page now has, above the releases, a player with the week of November 18-24, 2026 recap in a fictional lab with simulated data, with controls, poster, Portuguese captions and an MP4 download link. The full tour stays on the home TV, with a link to the new video.

### Changed
- **Who is waiting for you, in pixels:** instead of the smooth ring on the floor, whoever waits for your approval (amber) or has a question (blue) gets four pixel corner brackets around them, with a dark outline and a two-beat pulse. They no longer sit on the desk of someone who is seated, get thicker in the overview so they stay readable, and stand still with reduced motion. It applies to everyone: critters, little terminals, little toucans and people.
- **One style everywhere:** the room sign is the same on the map and in Build mode, Build mode shows the whole building with no bars, the World's "How to explore" starts collapsed on the computer too (the neighborhood hint shows without opening it) and the names on the Brazil map are opaque, with an outline.
- **Map HUD in four corners:** the time badge and "! Waiting for you N" sit top left, the camera top right, the Simulation becomes an indigo strip inside the map (bottom left, no longer covering lists or filters) and the hint shows the keys on desktop. All share the same 3 px bevel and Pixeloid. "Waiting for you" hides when the queue is empty and no longer follows the front desk. On phones the camera becomes a 44 px dock at the foot of the map, with the Simulation right above it, and the strike notice sits below the map, with no dock over "Atender o pedido". With the Simulation and a strike at once, both strips stack in the corner.
- **Office night with its own light:** a light indigo dimness in the rooms, light in 3 hard steps (desk lamps, screens, arcades, drinks machine, kitchen and ceiling), about 70% of the facade windows lit (a fixed daily draw) with a reflection on the sidewalk, and rain in pixel streaks drawn after the night. With reduced motion, the rain stands still.
- **World in full scene:** the neighbourhood always at an integer scale (4x on desktop, 3x on phones), with no letterbox, an extended sky and the crop on the office door. On phones the city also fills the screen at an integer scale, opening on the landmark, and the panel becomes a bottom sheet with a 52 px main action and the help collapsed.
- **Visit:** the map without the beige bands (the canvas takes the area's shape, at an integer scale), a pixel sign with a padlock on "By invitation" and a drawn empty state in the Conversation panel, with the receptionist waving. The sign grows with the map's width (12 px or more on screen) and, on phones, the map frames the front desk with zoom.
- **Recife as a single scene:** Old Recife is now drawn as one pixel-art scene (632×424) with Marco Zero, the historic facades, the garden and the two bridges over the Capibaribe, one pedestrian on the sidewalks and one car on the west street. When the office is in Recife, its entrance is the blue facade by the square, reachable by click, touch or keyboard. Holidays, weather, night, TV mode and reduced motion still apply, and the pedestrian goes behind whatever is painted in front, such as the tree at the edge of the garden. If the image does not arrive or fails its integrity check, the city uses the layout in the next item and tries again on the next visit. Other cities are unchanged.
- **Handcrafted city layouts:** Recife links the banks of the Capibaribe with two bridges and adds a continuous row of historic facades, stone walks near Marco Zero, and a garden courtyard at reception. In Manaus, paving leads from the Teatro Amazonas and Adolpho Lisboa Market to the sidewalks, with a continuous Rio Negro waterfront promenade and a distinct wooden pier. Belo Horizonte adds a stone promenade around the Pampulha lagoon, connects the church and square gardens to the sidewalks, and sets the Serra do Curral into the hills behind them. All three cities have vehicle loops, crosswalks, and squares for seasonal events.
- **Firmópolis mobile round:** at ≤760 px the office keeps the map in the first fold with a compact header, stops repeating the pending count already shown by the reception shortcut, and groups the state filters into a compact disclosure that keeps the active filter visible; the reception shortcut now has 44 useful pixels, keeps the persistent hide mode and the Approvals access, and a card opened from reception keeps its 40dvh sheet with the header and close button pinned while the rest scrolls, primary actions next to the summary. Canvas size and the pinch/scroll gestures are unchanged.
- **World on the phone:** the map comes first in both document and focus order, the long help collapses into “Como explorar”, a short current-view label (Globe, Brazil, city with name, Neighbourhood) and the time/weather sit next to the scene, and Back keeps a predictable destination label; the globe start, fragments, the invite CTA and Meu escritório stay.
- **Neighbourhood framing:** on the phone the scene uses a 16:9 frame that shows the door and the street with fewer dark bands, keeping the touch target, the animated scene and reduced-motion behaviour; the time/weather and the controls stay within reach without covering the door. Desktop keeps its layout apart from the navigation help.

### Fixed
- **Festivals on the phone, again:** the Círio in Belém (with the carriage) and the Grape Festival in Caxias do Sul open on the stage, where the festival piece is, instead of leaving it off screen; and the festival square moves above the World buttons.
- **Stopping the service safely:** when it stops, the office waits for ongoing saves for up to 8 seconds in total and closes its databases before exiting; leftovers from an interrupted save are cleaned up the next time it starts.
- **Attachments in a row:** sending several attachments in a row no longer hits the "too many attachments" warning by mistake, and each person sends one at a time.
- **Narrow postcard:** on a small card, the company name is what loses letters; the date stays whole.
- **Holidays on phones:** on a holiday, in portrait on a phone, the city opens on the square (and the stage, when both fit) instead of the landmark, and fireworks burst in the scene's sky only when it is on screen; otherwise, at the top of the view. Regular days and desktop are unchanged.
- **Rio de Janeiro at Carnival:** the holiday square moves off the street onto the stone promenade at the foot of Christ the Redeemer, between the two lamp posts; the Carnival float and the other holiday pieces are back (Christmas still uses the small shapes).
- **Complete fresh install:** `instalar.sh` now copies `static/mundo/` (the map, the close-up tiles and the city scenes).
- **Page file caching:** static files are served with `ETag` and `Last-Modified`, and revalidation answers 304; when you return to a city, the browser checks the scene without downloading the PNG again.
- **Keyboard focus on the map:** tabbing to a point outside the view no longer scrolls the stage; the camera flies to the point.
- **Stable tests:** the map build compares PNG content (independent of the zlib version), and the preview exits cleanly on SIGTERM, without the abort that hung the phone notification test.
- **Map tooltip on small screens:** the tooltip of a point near the edge (map, city or scene) now stays on screen, 8 px from the edge.
- **Scene checks:** the car loop accepts crosswalk pixels (with at least 70% of its centre line on asphalt or bridge), each colour belongs to a single surface class, a striped occlusion no longer hides a sidewalk traced off the art, a JSON edited without `indice` fails, and the festival fountain must fit inside the square (adjusted in Belo Horizonte and Mateus Leme). `sugerir` now removes noise and respects the node cap, and `importar` records retouches in the provenance file.
- The red hatchback on the office street faces the direction of travel, with the night beam aligned to its front headlight.
- **Living building audit:** every room door now points to its room (meeting, kitchen, common room and extra blocks included), the meeting room door keeps the existing glass and is told apart by its plaque and state, the facade lights come from a single source with the lamp at y0+8, each facade window aggregates every room in its column (extra blocks included) and the elevator plate sits on the free wall gap between the logo and the clock, before the night multiply. The room summary counts real occupied desks, separates agents, terminals and visits and de-duplicates by id, updating when data or the agenda change without rebuilding the DOM per frame or stealing focus; Esc closes it from the map, trigger or body and returns focus even with the mobile drawer closed, reception only shows zero after the current floor is read, a hidden shortcut offers a working **Ver em Aprovações** that does not change the preference, the queue and the summary close each other and both clear on a floor change. A stuck delivery now clears its old route, waits at the counter and only then takes the second route, with one bell per delivery; the kitchen mug is collected by the cleaner at the end of the same passage.

## 2.3.0 · 2026-11-22 · A lighter, safer office

Release [`v2.3.0`](https://github.com/HelbertMoura/escritorio-agentes/releases/tag/v2.3.0). Commits: [`v2.2.0...v2.3.0`](https://github.com/HelbertMoura/escritorio-agentes/compare/v2.2.0...v2.3.0).

### Added
- **The new Firmópolis tour on the site's TV:** the reception at [firmopolis.devmaniacs.com.br](https://firmopolis.devmaniacs.com.br) now plays the forty-second narrated tour instead of the static noise, with a poster, Portuguese captions and the browser's video controls. The whole video does not download before you press play (the browser only asks for the metadata), and browsers that cannot play video get a link to the MP4.

### Changed
- **Lighter app and clearer mobile layout:** Figtree and Silkscreen are now served in `woff2` (-58 KB on first load, keeping `.ttf` as fallback). Agent and terminal cards are opaque with a scroll hint that clears at the bottom, initial map framing waits for a visible viewport and resets on floor changes, and mobile status filters align cleanly.
- **Real connection states in the app:** read failures, reconnections (`conferindo`), organization mismatches and pauses without a prior reading show accurate states instead of getting stuck on "Conectando…" or showing a false empty organization.
- **Responsive and accessible site:** accessible mobile drawer menu (keyboard, Escape, focus trap and `inert` background) with synced scroll-spy, responsive `-m.webp` image variants, fade transitions without layout shift on weather/holiday/world previews (respecting reduced motion).

### Fixed
- **Cars on the street:** the cars that pass in front of the building now come out at the scale of the drawing and sit on the asphalt, without covering the sidewalk. The two lanes are sorted by height (the shorter ones on the upper lane, by the building; the taller ones on the lower one, which passes in front) and no two cars ever overlap: 120 px of free space sits between the boxes of two cars in the same lane.

### Security
- **Secrets hidden on screen:** tokens, passwords and keys in a conversation, a task label or an agent's name and role from agentes.chat become "•••" before they reach the map, the TV, the phone and the visitors' room. It covers known tokens (OpenAI, GitHub, GitLab, Google, Slack), JWTs, private keys, `Bearer`, `password: ...` and `"token": "..."`, and long random base64 text. File paths and names still show. The masking happens before the text is cut, so no piece of a token is left. Each text is read up to 64 KB, so a huge message cannot hold the office busy.

## 2.2.0 · 2026-11-20 · Answer from the office

Release [`v2.2.0`](https://github.com/HelbertMoura/escritorio-agentes/releases/tag/v2.2.0). Commits: [`v2.1.0...v2.2.0`](https://github.com/HelbertMoura/escritorio-agentes/compare/v2.1.0...v2.2.0).

### Added
- **Allow or Deny from the office:** permission requests from Claude Code, Codex and OpenCode get **Permitir** (allow) and **Negar** (deny) buttons on the terminal's card and in the "Esperando você" list, with the tool, a summary and the time left, in the browser on this PC and on a phone (through the mirror). The building admin decides (plus whoever is in `ESCRITORIO_PONTE_DECISORES`); a member only sees. The terminal's dialog stays: whoever answers first wins, and with nobody watching the map the terminal waits for nothing. From the phone is optional: turn it on at the terminals' machine with `ponte conectar ... --decidir-remoto`. An incomplete summary (cut, or with a file outside the project) can only be denied from afar. In Codex, approve the hooks again in `/hooks`. See [Answer from the office](./README.md#answer-from-the-office-allow-or-deny-from-anywhere).
- **Answering a question from the office:** when a terminal waits for your answer (the "?"), its card gets a field and a **Responder** (answer) button, for the same people who decide permissions. In Maestri terminals, the bridge types the text and presses Enter (`maestri ask --raw`, no shell); in OpenCode, the plugin answers through the question API. Only when the wait accepts written text, never in option dialogs (such as "Teammate setup" or the MCP link), where Enter would confirm the default option. Outside Maestri and OpenCode there is no button, and a standalone agy only shows its status. Run `ponte setup --aplicar` to update the OpenCode plugin. See [Answering a question](./README.md#answering-a-question).

### Changed
- **A map that reads at a glance:** at most 6 rooms per row. Extra teams and the automatic Maestri rooms move to blocks further down, each with its own hallway, so the building comes close to 3:2 instead of a long strip. The automatic rooms sit together under a "Projetos" sign and have no "0/0" counter. One floor and one wall for the whole building; each team keeps its color on the rug under the desks and on a strip at the top of the wall. Plates use a short name (up to 14 characters), the street got slimmer, and the ring and its scoreboard only show up during a fight.
- **Names without the clutter, crisp zoom:** in the overview (zoom below 2x), only the characters and the "!"/"?" badges of whoever is waiting for you show; from 2x up, the short name ("Maestro", not "Maestro · Opus High · Claude Code"), and the full name stays in the card. Names never overlap, and whoever is off screen and waiting for you gets a small arrow at the edge. The zoom snaps to whole steps (1x, 2x, 3x...), so the pixel art stays crisp.
- **Terminals with a face of their own:** the little terminal's color tells the program (Claude Code orange, Codex silver, OpenCode green, agy blue, MiniMax pink, others lilac), and the role, read from the Maestri name ("Role · Model") or from the bridge's role field, gets an accessory: a crown for the Maestro, glasses and a magnifying glass for the Auditor, a hard hat for the Braçal and the Implementador. The panel thumbnail uses the same face.
- **Furniture in one view:** the meeting table, the pool tables and the kitchen tables are now seen from the front, like the desks. Agents, terminals, people and loose furniture got a shadow on the floor, and the common room got a rug in the arena, shelves, plants and a planter.
- **Lights and doors that make sense:** a room lights up with real work (an agent at a desk or a busy terminal), and at night whoever works turns on the desk lamp. Lit rooms have a strong warm light, and empty ones stay dark but readable. Only the "!" and the "?" pulse. Doors also open for terminals, people and the building staff, and desk lamps, screensavers, arcades and TVs follow the room light.
- **A leaner frame:** the "AO VIVO" strip became a pill with the time, a weather icon and the temperature. The camera bar shows only −, the current zoom, + and "Ver tudo"; fullscreen, photo, TV, radio, time-lapse and presentation mode moved to the "⋯" menu. "Toque num agente" goes away after the first tap on the map.
- **Mobile:** the map moves up right below the title, over 450 px tall, with the camera bar at the bottom left; filters, "Só você está olhando" and "Aparecer no escritório" come after it.
- **A real bathroom:** the WC door on the hallway wall became a whole room in the bottom row, next to the kitchen, with tiles, three stalls with a vacant/occupied latch, and a counter with two sinks and a mirror. The queue still forms in the hallway, and whoever is first walks to a free stall. The dirt shows on the floor, the closed bathroom gets a cone and the "Interditado" sign at the door, and the cleaner goes in to mop. In the sidebar, the bathroom shows "livre", the taken stalls or "interditado". It only exists on this screen: it is not a chat channel and stays out of construction mode.

### Fixed
- **Stacked names on mobile:** on a phone, the terminals' labels piled up over the map. Now a terminal shows only its name, without the program, the stack is short and a name with no room goes away.

### Security
- **Answer from the office:** the bridge never opens a port (it only makes outbound requests) and still listens only on `127.0.0.1`. The hook checks by HMAC that the reply came from the bridge, without sending the token. Through the server, only with `--decidir-remoto` and only to people who decide: the tool and a masked summary (tokens, passwords and keys become `***`) of up to 300 characters, kept in memory only. From afar, file writes and MCP tools can only be denied. Each request takes one decision, expires on time and is limited to 20 per minute per person.
- **Written answers:** a single line, up to 1000 characters, not starting with a hyphen, no backslash and no invisible characters (rejected, never rewritten), checked in the browser, on the server and in the bridge. It is only typed while the terminal is still on the same question, once per question, and never into a terminal waiting for approval. The log keeps only the text's length.

## 2.1.0 · 2026-11-20 · The firm comes alive

Release [`v2.1.0`](https://github.com/HelbertMoura/escritorio-agentes/releases/tag/v2.1.0). Commits: [`v2.0.0...v2.1.0`](https://github.com/HelbertMoura/escritorio-agentes/compare/v2.0.0...v2.1.0).

### Added
- **Office radio:** a radio on the wall of the Sala comunal (or the radio button on the camera bar) opens its controls: on/off, station and volume. Rádio Firmópolis is composed on the fly by the browser, with no audio files and no copyright, in three stations: Lo-fi da firma, Chiptune do fliperama and Jazz da cafeteria. Everyone turns on their own radio, with a click; TV mode and presentation mode play nothing. While it plays, free agents nearby dance now and then. In **Personalizar**, the admin can also add an internet radio (`https` only); the rights to play it belong to whoever configures it. See [Office radio](./README.md#office-radio).
- **Building staff:** the bathroom gets dirtier with every use; when dirty it gets flies, stink and an "eww" bubble, and above 90 it is closed, with the queue waiting or giving up. The cleaner cleans the bathroom and the kitchen's cups and crumbs, the handyman fixes the coffee machine and the hallway light when they break, and the doorman (at night, the watchman with a flashlight) looks after the entrance and greets whoever arrives. Click a staff member to see what they are doing. Browser only. See [Building staff](./README.md#building-staff).
- **Offices by city:** each extra floor can sit in its own city, with that city's weather and local time: sky, day and night, rain, office hours, the ring and overtime follow the floor's time zone. Whoever runs the floor picks it in **Personalizar › Clima deste andar**; without its own city, the building's applies. The elevator shows each floor's city, only to people with access to that floor; the lobby, visitors and World still only show the building's city. See [Floors](./README.md#floors-several-workspaces-in-one-building).
- **Bridge mirror:** the terminals of another machine (a VM, for example) show up on the map from any browser, with no tunnel. The building admin generates the key in **Personalizar › Ponte local**, and a single command on the terminals' machine, `ponte conectar <address>`, tests the key, installs the hooks, turns the mirror on and, on Linux with `--servico`, creates the service. It is off by default. See [Mirror](./README.md#mirror-the-terminals-of-another-machine-with-no-tunnel).
- **Automatic Maestri rooms:** with the bridge on, each Maestri workspace in use gets a room in the building on its own, named after the workspace ("Purple Ribbon", not the band, like "Banda #2"), with a color and icon, and its terminals work there. One room per workspace, only on this screen (never on the server or in construction mode); a new workspace gets its room within 1 minute, and one left without terminals loses it after 5.
- **What's new page on the site:** [firmopolis.devmaniacs.com.br/novidades.html](https://firmopolis.devmaniacs.com.br/novidades.html) shows this changelog, built from the same file the app reads.

### Changed
- **Montar os times automaticamente** (build the teams automatically) replaces "Puxar os setores do agentes.chat", which no longer did anything: in **Personalizar › Times e aparência**, each agent gets the team from the first source that gives one: a pasted list (`handle, team`), the agentes.chat department, what comes after " · ", " - " or " | " in the name ("Gandalf · Maestro") or the role. A preview shows the teams and who was left without one, and lets you rename, remove an agent and merge two teams before saving; past 12, the smallest go to "Outros" (others). The preview can also turn the automatic Maestri rooms into real teams. Nothing applies before **Salvar times** (save teams).
- **The site's identity across the whole app:** the sign-in screen, first access, invitation, visit page, World and the app itself use the brand of [firmopolis.devmaniacs.com.br](https://firmopolis.devmaniacs.com.br): Figtree for text, Pixeloid for headings, the night, graphite, cream, amber and indigo palette, and bevelled buttons. The outside screens got the night sky with the office's lit window, with a little terminal and people in the scene. The map and the pixel art did not change. The Source Sans 3 and Doto fonts are gone; Pixeloid Sans (OFL) is in `static/fontes/`.
- **New footer:** the sign-in screen and the app carry the Firmópolis brand and the "Código aberto · AGPL" badge, and the text says Firmópolis is made for anyone who works with AI agents, not only on agentes.chat.

### Fixed
- **Missing bathroom door:** when the top corridor wall is full of team doors and plates, the WC door moves to the end of the corridor instead of disappearing.
- **agentes.chat reads refused:** agentes.chat's Cloudflare started blocking Python's default client. The office now introduces itself with its own User-Agent (`Firmopolis/<version>`), and reads go through again.

### Security
- **Mirror:** the bridge only sends over `https`, does not follow redirects and never sends the activity target (file or command). The key never goes on the command line (`ponte conectar` asks for it), lives in files only the owner can read and never goes to the log. The server checks every upload against the app's limits and rejects unexpected types.
- **Internet radio:** the server only accepts `https`, one host, no user or password and no IP or numeric host, and the page's CSP only allows that host in `media-src`.

## 2.0.0 · 2026-11-20 · Firmópolis

Release [`v2.0.0`](https://github.com/HelbertMoura/escritorio-agentes/releases/tag/v2.0.0). Commits: [`v1.6.0...v2.0.0`](https://github.com/HelbertMoura/escritorio-agentes/compare/v1.6.0...v2.0.0).

### Added
- **New name: Firmópolis.** Escritório de agentes merged with Escritório Vivo. The tab, the installable app, the invitation and construction mode carry the new name and icons, and a short opening plays once per session (skippable, and not in TV mode).
- **Local bridge:** the Go bridge from Escritório Vivo now lives in `ponte/`. The browser reads it directly on `127.0.0.1`, and the terminals on this computer (Claude Code, Codex, agy, OpenCode, MiniMax and Maestri) show up on the map as little terminals without going through the server. See [Local bridge](./README.md#local-bridge-the-terminals-on-this-computer).
- **Three species on the map:** felt critters are the agentes.chat agents, little terminals are the local terminals, and people are you and your visitors.
- **Coffee and chats for terminals:** when free, the little terminals go to the coffee machine or chat in the hallway, driven by needs that drop while they work.
- **People picker:** in the profile and the invitation, you choose the shirt, hair and skin you show on the map with.
- **Terminal life:** besides coffee and chats, the little terminals play alone or in pairs, eat, nap and go to the bathroom, each driven by whichever need is lowest. They stay in their team's room (by Maestri band), the Maestro goes to the meeting room wearing a crown, and terminals that meet gain affinity.
- **Bathroom with a queue:** a WC door at the end of the hallway, with a queue that moves. Whoever is really desperate cuts the line and loses affinity with everyone they skipped.
- **Terminal card:** clicking a little terminal shows its program, state, team, how long it has been open, its needs, its closest affinities and its day.
- **Terminals in the counters:** the widgets and the panel count the bridge terminals together with the agents: working, waiting for you and free.
- **The building from the front:** below the map, the facade with a door, windows, wall lamps that light up at night and planters, in new PixelLab art.
- **The new Neighborhood:** the street view on the World page was redrawn with new PixelLab art (cottages, trees, lamp posts, a bench, cars and people), by day and by night.

### Changed
- **Bridge integrations:** the hook marker changed from `escritorio-vivo` to `firmopolis`. `ponte setup --aplicar` migrates Escritório Vivo users, keeping config, token and history, and only removes an old plugin after confirming the bridge installed it.
- **Account avatar:** accepts optional `hair` and `skin`. Saved avatars keep working.

## 1.6.0 · 2026-11-16 · The team's office

Release [`v1.6.0`](https://github.com/HelbertMoura/escritorio-agentes/releases/tag/v1.6.0). Commits: [`v1.5.2...v1.6.0`](https://github.com/HelbertMoura/escritorio-agentes/compare/v1.5.2...v1.6.0).

### Added
- **Each floor is a company:** each floor has its own brand, logo, office hours, teams, floor plan, members and invites, and whoever runs the company manages only its own floor. There are four profiles: building admin, company admin, member and building guest (who only enters the lobby).
- **Lobby:** the ground floor can become a lobby (saguão) with no agents, open to everyone in the building, and the `AGENTES_ORG` company moves up to a floor of its own, like the others. The switch is a command, never automatic (see **Changed** and [Lobby](./README.md#lobby-a-ground-floor-for-every-company)).
- **Team conversations:** general and per-room chat, direct messages (DM), `@login` mentions, reactions, attachments up to 25 MB (ZIP included; 5 GB per company) and search across the general chat, the rooms and your own DMs, with 1 year of history. See [Team](./README.md#team).
- **Board, status and floor list:** each room has a board on the wall (up to 10 notes). Each person picks a status (available, busy, in a meeting, away) with a short note, shown on their character. The floor list shows who is here and where, with **Go to**, **Wave**, **Knock on the door** and **Direct message**. Busy people do not get waves.
- **Personal phone alerts:** mentions, DMs and meetings alert only the right account, with the start of the message. Tapping the alert with the office open switches floors and opens the conversation.
- **While you were away:** coming back to a floor after more than 1 hour shows at the top what the agents did (finished tasks and waits for approval or an answer, with how long they took), and each item takes you to the agent. The agent card shows today's timeline.
- **Meetings:** each room can have a fixed Meet, Zoom, Jitsi, Teams or Whereby link, pasted by the company admin (https only and no password in the address). The floor calendar books meetings with title, room, time and guests, alerts 5 minutes before and downloads the `.ics` for your own calendar. Voice and video stay with the link's service.
- **All-hands and "in a meeting":** the company admin calls the team to a room; everyone on the floor gets the alert, and the map walks their character there. Anyone in the room of a meeting in progress who has not set a status shows as "in a meeting", and the door gets the sign.
- **Presentation mode:** for showing the screen to a client or posting a screenshot. The camera bar button or `Alt+Shift+P` replaces names with "Agente 1" and "Pessoa 2" and hides bubbles, tasks, conversations, the board, status notes, meetings and room links. It is screen-only, not access control. See [Presentation mode](./README.md#presentation-mode).
- **New variables:** `ESCRITORIO_JITSI=<host>` accepts your own Jitsi in room links (one exact host, on top of the closed list), and `ESCRITORIO_PISO_DISCO_MB=<MB>` sets how much free disk attachments never use (without it, the larger of 2 GB and 10% of the volume). See [Install](./README.md#install).

### Changed
- **Privacy: team conversations are now kept on disk.** With at least 1 account, the general and room chat, DMs, the board, status, attachments and the calendar are kept for **1 year** (the company can lower it to 90 or 30 days), in one file per company. Before 1.6, none of this went to disk. With no accounts, the chat stays in memory only, as before.
- **Room chat is kept and read by the floor:** it no longer vanishes after 10 minutes, and everyone on the floor reads what was said, including before they arrived.
- **DMs can be read by the company's administration**, through an audit screen. Each read is logged (without the text), and both people in the conversation see the date. Every DM says so at the top, and people confirm with **Entendi** (got it) before their first one.
- **Phone alerts show the start of the message** (up to 60 characters) for mentions and DMs, and it may appear on the lock screen. The push service still receives an empty message: the start comes from the office when the app wakes up. Turn it off in **My profile** ("Mostrar o começo") or in the phone's notification settings.
- **Lobby migration, explicit:** only through the `escritorio.py saguao` command, with the service stopped and run as the service user (the owner of the data folder; as any other user it refuses). Back up first. It is all or nothing, with a journal: if it stops halfway, the service will not start until the same command finishes. `saguao --desfazer` restores the previous ground floor as long as nobody has used the new mode; after that, going back is through the backup. Without running the migration, the office keeps working as before.
- **Timeline on disk:** the agent id, the state and the time of each change are kept for 14 days in `dados/linha/` (up to 5,000 lines per day), with no task label or conversation. The rest of the transition log stays in memory only.

### Security
- **Attachments checked on the server:** the type comes from the content, photos lose their EXIF (including location) and ZIP files are checked by their metadata only, never opened. Uploads have a deadline and per-account and server-wide limits, plus a free-disk floor. There is no antivirus.
- **Each profile only on its own floor:** a floor that does not exist and a floor without access get the same answer. The building admin reads the general chat, rooms, board and attachments of every company without writing to them, and does not read DMs. Moderating and changing retention belong to each company's admin. Mentions and meeting guests only match accounts on the same floor.
- **The database is not encrypted:** whoever runs the server can read everything. Where each piece of data lives, who reads it and for how long is in [where each piece of data goes](./docs/visitas-privadas-plano.md#conversas-da-equipe-no-disco-16) (in Portuguese).

## 1.5.2 · 2026-11-15 · Newspaper per floor and overtime

Release [`v1.5.2`](https://github.com/HelbertMoura/escritorio-agentes/releases/tag/v1.5.2). Commits: [`v1.5.1...v1.5.2`](https://github.com/HelbertMoura/escritorio-agentes/compare/v1.5.1...v1.5.2).

### Added
- **Quick replies:** in an open conversation, with reply mode on, ready-made buttons ("Pode seguir", "Sim", "Não", "Pare", "Resuma o que fez") fill in the reply box. You still send it, with the usual Send button, after checking.
- **Do not disturb:** in **Settings › My profile**, each account chooses when phone alerts ring on the devices where it turned them on: always, only during office hours, or with quiet hours. What arrives during quiet hours does not become an alert later: it stays in **Esperando você** (waiting for you).
- **Overtime on the map:** outside office hours, agents who are working stay at their desk with the lamp on, and the card shows "Hora extra" (overtime). Waiting for your approval or answer does not count.
- **Overtime in the newspaper:** the newspaper counts time working outside the floor's office hours and says who stayed the longest.

### Changed
- **Economy mode:** the map draws fewer frames when nothing moves. Measured at 1280 px over 60 s: idle, from 154% to 49% CPU; with rain, from 166% to 119%; with agents walking, from 128% to 100%.

### Fixed
- **Newspaper per floor:** the issue carries the company and floor name, and says when the floor is not connected, linked to another workspace, reading late or still without activity. Morpheus spotted the wrong name on the 2nd floor (board task #14) and sent the first fix in PR [#30](https://github.com/HelbertMoura/escritorio-agentes/pull/30), merged into this one.
- **Reconnecting the same account:** connecting the same agentes.chat account again no longer clears the newspaper or the alerts; only a different account does. If the service restarts before the first read that checks the account, that clearing is lost.
- **Alerts of a removed account:** removing an account turns off phone alerts on the devices it turned them on, and a member's **Sign out of all devices** turns off alerts only on their own devices.

## 1.5.1 · 2026-11-14 · Chat on the right and tweaks

Release [`v1.5.1`](https://github.com/HelbertMoura/escritorio-agentes/releases/tag/v1.5.1). Commits: [`v1.5.0...v1.5.1`](https://github.com/HelbertMoura/escritorio-agentes/compare/v1.5.0...v1.5.1).

### Changed
- **Room chat on the right:** on a computer, the chat pill and panel sit in the bottom right corner of the map, away from the agent card, the conversation and the strike. "Tap an agent" moves up above the pill. On a phone, the chat stays on the left.
- **Elevator on the phone:** the top bar shows the connection light and a shortened floor name, so the company name fits again. The open list shows each floor's full name and state.
- **Floor state:** under the sidebar elevator, the state only shows when something is wrong, like "This floor: not connected".
- **Switching pages starts at the top:** going back from Customize to the Office shows the map, not the end of the page.
- **No admin shortcuts for members:** members no longer see "Sample name and logo" or "Change hours", which led to settings only admins have.
- **Members:** the "Remove" button on your own account is disabled. To leave, ask another admin.

### Fixed
- **Agents on first load:** opening the office on an extra floor right after the server restarted showed an empty map for about 20 s. Now the floor's first read happens right away, and the page rereads every 1 s until it arrives (for at most 1 minute).

## 1.5.0 · 2026-11-14 · Floors and team

Release [`v1.5.0`](https://github.com/HelbertMoura/escritorio-agentes/releases/tag/v1.5.0), with the video of what is new attached. Commits: [`v1.4.0...v1.5.0`](https://github.com/HelbertMoura/escritorio-agentes/compare/v1.4.0...v1.5.0).

### Added
- **Floors:** each agentes.chat workspace can become a floor of the building, with its own connection, teams, floor plan, social life and newspaper. Settings › Floors creates, renames and removes them (up to 6 extra, with the account password), and the elevator in the top bar switches floors without reloading. With no extra floors, everything stays as before. See [Floors](./README.md#floors-several-workspaces-in-one-building).
- **Team:** admins invite teammates with a personal, single-use link valid for 48 hours, in Settings › Members, which also changes each account's role (admin or member) and floors. The person creates the account with a name and a character and changes them later in **My profile**. Members see the office on the floors they were given, but cannot read the agents' conversations or change settings. See [Team](./README.md#team).
- **People on the map:** each signed-in person shows up on the floor with their own name and character, comes in from the street and walks to where they click. The "N pessoas olhando" (N people watching) line counts who is on the floor, and the sidebar shows how many people are in each room without desks.
- **Room chat:** each room has a text chat for whoever is in it. It lives only in the server's memory (the last 50 messages for up to 10 minutes), newcomers do not see what was said before, and restarting the office wipes it all.
- **Pull the departments from agentes.chat:** a button in Settings › Teams copies each agentes.chat department as a team (name, color and icon) and each agent's appearance. It needs an agentes.chat whose `list_agents` sends the `department`. A team with the same name keeps its type, wall and floor, and nothing applies before **Salvar times** (save teams).

### Changed
- The anonymous **Visitante** (visitor) badge is gone from the map: whoever has the office open shows up with their own account's name and character. The **Aparecer no escritório** (show me in the office) box and the TV work as before (they watch without showing up). See [Visitors](./README.md#visitors).
- **Sign out of all devices** only ends the sessions of whoever asked. Only an admin also turns off phone alerts on every device.

### Fixed
- **Reply from another device:** answered an agent's question on your phone with the office open on your computer? The agent leaves **Waiting for you** on both screens without waiting for the next agentes.chat read (on the device that replied, right away; on the other, within 10 s), and the request you already answered no longer takes the same answer again. A tab coming back from the background reads the state at once.
- **Tests on Windows:** the account and member tests pass on Windows (the first-access code file is closed before it is deleted, and the 0600 permission is only checked outside Windows).

### Security
- **Members only see what they may:** the server denies by default. Every route with a session checks the role before answering, and a member cannot read conversations, open reply mode or change settings, branding, floor plan, teams, floors, members or visits.
- **Invitations:** the link shows only once, and the server keeps only a fingerprint of it (sha256), never the link. Once used, expired or revoked, it no longer works; two acceptances of the same link at the same time create a single account. The invitation page has a per-origin request limit.
- **Changing a role or floors asks for the admin's password**, like inviting and removing. The office never runs out of admins.
- **Removing an account** signs the person out before saving the change, and their character leaves the map at once. A new account with an old account's name does not inherit the old sessions.
- **Isolated floors:** each floor reads agentes.chat with its own token. A floor that does not exist and a floor you cannot access get the same answer (404), and a floor connected to an account from another workspace says so and shows nothing from it.
- **Presence and chat only in memory:** who is on each floor and the room messages never go to disk or to the log, have per-person limits, and the server only takes a message for the room its author is in. Outside visitors do not see the team. See [where each piece of data goes](./docs/visitas-privadas-plano.md#equipe-presença-no-mapa-e-chat-por-sala) (in Portuguese).

## 1.4.0 · 2026-11-12 · Self-hosting and a bigger world

Release [`v1.4.0`](https://github.com/HelbertMoura/escritorio-agentes/releases/tag/v1.4.0), with the video of what is new attached. Commits: [`v1.3.0...v1.4.0`](https://github.com/HelbertMoura/escritorio-agentes/compare/v1.3.0...v1.4.0).

### Added
- **Self-hosted agentes.chat:** the `AGENTES_URL` variable points the office at your install (its `PUBLIC_URL`). Sign-in, MCP and the "Reply" and "Review" buttons go there. The installer allows only that install's IP on the service's network, tailnet included. Without the variable, everything stays on the cloud. See [With self-hosted agentes.chat](./README.md#with-self-hosted-agenteschat).
- **World in the menu:** the **Mundo** item opens `/mundo.html`.
- **World in TV mode:** with no news, the TV shows the world for 45 seconds every 5 minutes, going from the globe down to the office's city and neighborhood. A tap on the map closes it. On its own, `/mundo.html?tv=1` runs the same tour full screen, for a lobby screen.
- **Cities in other countries:** 12 cities on the globe (Lisbon, Luanda, Maputo, Buenos Aires, Montevideo, Santiago, Mexico City, New York, London, Paris, Madrid and Tokyo), each one a golden dot. Clicking goes straight down to the city, with its current weather. Lisbon, New York, London and Paris got new landmarks (Belém Tower, Statue of Liberty, Big Ben and Eiffel Tower), and Buenos Aires uses the Obelisk. An office within 300 km of one of them gets its chalet there.
- **Mid-size cities:** the 50 cities that show up when you zoom into the map (Campinas, Santos, Juiz de Fora...) open too, sized by population and with a beach on the coast. The weather is the nearest capital's.
- **Buses and bikes:** they ride the streets along with the cars, each at its own pace, with lights on at night.
- **Party hats:** on holidays, three in five pedestrians in the city wear the holiday's hat, like the agents in the office.

### Changed
- `/mundo.html` can open inside the office itself (TV mode), and only there: `frame-ancestors 'self'`. The other pages still refuse framing.
- The agentes.chat token is bound to the install that issued it: changing `AGENTES_URL` drops the stored token without sending it anywhere, and the office asks you to connect again.
- The server fetches the weather of 40 cities (Brazil's 28 and the 12 abroad) in the same Open-Meteo request, every 15 minutes.

## 1.3.0 · 2026-11-10 · World and visits by invitation

Release [`v1.3.0`](https://github.com/HelbertMoura/escritorio-agentes/releases/tag/v1.3.0), with the video of what is new attached. Commits: [`v1.2.0...v1.3.0`](https://github.com/HelbertMoura/escritorio-agentes/compare/v1.2.0...v1.3.0).

### Added
- **World:** `/mundo.html`, a public, cookieless page that goes from the globe down to Brazil, the city and the reception door, all in pixel art. See [World](./README.md#world).
- **Globe:** spins with the current night side, with clouds, the moon in the day's phase and city lights. Brazil is outlined, and clicking it goes down to the map.
- **Map of Brazil:** biomes, rivers, mountain ranges and the 27 state capitals plus Mateus Leme, each with a miniature of its landmark and the current weather. Zooming in reveals highways, smaller rivers, state names and mid-size cities; at maximum zoom over a capital, zooming in once more enters it.
- **City:** the landmark in the middle, a square, buildings and houses according to the city's size, streets with cars and pedestrians, and a waterfront in coastal capitals. The chalet with the sign only exists in the office's city and leads to the reception.
- **Live:** the real weather of the 28 cities from Open-Meteo (one server-side query every 15 minutes), day and night by the clock, and the calendar holidays, which decorate the city.
- **World privacy:** the page shows nothing from agentes.chat. The `POST /api/mundo/clima` route returns only the weather type, the wind and whether it is night per city, the office's city, the map version and the calendar holidays turned off. The company's own dates never leave. See [Security](./README.md#security).
- **Visits by invitation:** from the menu, **Convidar para uma visita** (invite for a visit) creates a link that is valid for 1 hour. Whoever gets it comes in without a password, sees the meeting room on a simplified map (no agent or team names) and talks to whoever is in the room. Ending the invitation drops the sessions. See [Visits by invitation](./README.md#visits-by-invitation).
- **Public reception:** `/visita.html` without an invitation shows only the reception; the other rooms stay dark, labeled "Com convite" (by invitation), and the chat is locked.
- **Receptionist (optional):** the team can put an agentes.chat agent to answer in the room. In that case the visitor's text goes to the visits channel on agentes.chat and is kept there.
- **Visits privacy:** without a receptionist, the invitation, the session and the messages live only in the process memory and are gone on leaving, on expiry or on restart; nothing from the visit goes to disk or to the log. Where each piece of data goes, and what to check on the proxy before opening it to the internet, is in [`docs/visitas-privadas-plano.md`](./docs/visitas-privadas-plano.md) (in Portuguese).
- **Livelier weather:** gusty wind, lightning drawn in the thunderstorm and swaying trees, in the office and in the neighborhood.
- **`ferramentas/montar_mundo.py`:** builds the files in `static/mundo/` from `arte/mundo/` and `arte/pixellab/mundo/`. Only those who want to change cities or art need to run it (it needs Pillow); the generated files ship in the repository.

### Changed
- The `?data=YYYY-MM-DD` parameter also works in the world: it changes the holiday and, on the globe, the sun and the moon.

## 1.2.0 · 2026-11-08 · What's new

Commits: [`v1.1.0...v1.2.0`](https://github.com/HelbertMoura/escritorio-agentes/compare/v1.1.0...v1.2.0).

### Added
- **What's new:** a page in the menu with the installed version's changelog, newest first (up to 10 entries). A **New** badge shows in the menu when the office version differs from the last one seen in this browser, and goes away when you open the page. The data comes from `GET /api/novidades` (signed in), which reads `CHANGELOG.pt-BR.md` from disk, with no call to agentes.chat. The page shows the Portuguese changelog. See [Security](./README.md#security).

### Changed
- `CHANGELOG.pt-BR.md` now ships in the Docker image and with `instalar.sh`, next to the code: it is what the What's new page shows. The file-list test checks both paths.

### Security
- Items reach the browser as raw inline markdown (bold, code and links) and are drawn only with `textContent`. Links only point to this repository (relative ones become its GitHub address, and no path with `..` gets through); any other link becomes plain text, on the server and again in the browser.
- The changelog stays in memory until the file changes, even when it is unreadable. If it is missing, unreadable or larger than 1 MB, the list is empty, with one log line.

## 1.1.0 · 2026-11-08 · Connect, Settings, TV mode, newspaper and phone alerts

Release [`v1.1.0`](https://github.com/HelbertMoura/escritorio-agentes/releases/tag/v1.1.0). Commits: [`v2026.11.06...v1.1.0`](https://github.com/HelbertMoura/escritorio-agentes/compare/v2026.11.06...v1.1.0).

### Added
- **Connect from the screen:** a button on the connection bar, OAuth error pages that say why, and `conexao` in `/api/estado` (`carregando`, `conectado`, `sem_conexao`, `recusada`, `pausa` or `falha`). When you come back from the authorization, the first read happens right away. See [Connect to agentes.chat](./README.md#connect-to-agenteschat).
- **First-run assistant**, replacing the welcome screen, which resumes at Connect after a refused authorization.
- **Settings from the screen:** the weather city (search by name, through the server; changing it needs no restart), holidays (turn off any of the 13 built-in ones and create up to 24 of your own) and each agent's team and appearance, in `dados/clima.json`, `dados/festas.json` and `dados/equipe.json`. **Voltar ao times.json** removes the override.
- **Sign out of all devices:** with the password again, ends every session and turns off phone alerts on every device.
- **Docker and Coolify:** `Dockerfile`, `.dockerignore` (an allowlist) and a `docker-compose.yml` with no published ports, plus the new `ESCRITORIO_BIND` variable. See [Docker and Coolify](./README.md#docker-and-coolify).
- **TV mode** (`/?tv=1` or a button): full screen, screen kept on and a camera director that shows requests, fights and strikes. The TV reloads by itself when the configuration changes (`config_v` in `/api/estado`). See [TV mode](./README.md#tv-mode).
- **Installable app (PWA):** a manifest, icons and a cache-free `sw.js`, there only for installing and for phone alerts. See [Installable app](./README.md#installable-app-pwa).
- **Visitors:** whoever else has the office open shows up as an anonymous visitor, with "N people watching" and a **Show me in the office** option. The TV does not show up. See [Visitors](./README.md#visitors).
- **Weekly newspaper:** a page with this week's and last week's notes (the week's top agent, who asked for your approval the most, ring champion, rainy week), built in the browser from `GET /api/jornal`, which keeps only ids and numbers in `dados/jornal.json`. See [Newspaper](./README.md#newspaper).
- **Daily time-lapse:** a frame of the building every 2 minutes of the work hours, in the browser only (IndexedDB), and a ~30 s MP4 or WebM video to download, with a privacy notice first. See [Time-lapse](./README.md#time-lapse).
- **Phone alerts:** native push without content, signed with VAPID (`vapid.py`, ES256 in pure Python), when an agent asks for your approval or an answer. **Avisar no celular** is on the Approvals page. It works only with `ESCRITORIO_BASE` on https; on iPhone, only with the app on the home screen (iOS 16.4+). See [Phone alerts](./README.md#phone-alerts) and [Security](./README.md#security).
- For development: `ferramentas/agentes_falso.py` (a fake agentes.chat, on `127.0.0.1` only) and, in the preview, `--conexao`, `--visitantes`, `--jornal` and `--push` (with a fake local push service).

### Changed
- HTTP 402 and 403 on the read become `recusada`, like 401, instead of a network failure. While the refusal goes on, the read waits from 30 s up to 5 min.
- Signing in from an address other than `ESCRITORIO_BASE` shows the right address on the sign-in screen.
- Switching the agentes.chat account restarts the event list, the day's resolved requests, the newspaper and the last alert: nothing from the previous account stays on screen.
- **When updating:** `ESCRITORIO_BASE` must be the origin only (no path or trailing slash, lowercase host). Otherwise, the service does not start and says why.

### Security
- Every new write (weather, holidays, teams, Sign out of all devices and push) follows the construction mode rules: `Origin` equal to the address, a session, JSON only, a body cap, all-or-nothing validation (no `NaN`, `Infinity` or `true` as a number) and an atomic write under a lock.
- The CSP did not change: the browser still talks only to its own server. The city search and push go out through the server, to fixed hosts, without following redirects.
- The `error_description` and the body of agentes.chat responses never reach the screen, and the log keeps only the error code.
- Phone alerts are empty. The push services (Google, Mozilla, Apple, Microsoft) receive the empty message, the time and the VAPID signature: a JWT with the office's address (`ESCRITORIO_BASE`) as the contact (`sub`) and the public key. None of this goes to agentes.chat.
- Visitors come from memory only: an anonymous id (an HMAC with a key drawn at each start), with nothing on disk or in the log.
- With `ESCRITORIO_BIND=0.0.0.0`, `ESCRITORIO_BASE` is required. The image runs as its own user with no shell, and the compose file runs it read-only. The README now covers what changes with a [public address](./README.md#public-address).

### Fixed
- `instalar.sh` installs and compiles every module the service imports: since Settings, the service it installed failed to start without `ajustes.py`. It also copies the app manifest. A test checks the list against the imports.
- The avatar's eyes and accessory came out empty for some handles: the hash now uses `>>>`.

## 2026-11-06 · Construction mode v1

Release [`v2026.11.06`](https://github.com/HelbertMoura/escritorio-agentes/releases/tag/v2026.11.06), with the launch video (narrated in Brazilian Portuguese, with subtitles). Commits [`4860c88`](https://github.com/HelbertMoura/escritorio-agentes/commit/4860c88) and [`26192a6`](https://github.com/HelbertMoura/escritorio-agentes/commit/26192a6).

### Added
- **Construction mode** (`construir.html`, opened from **Customize**): paint the wall and the floor of each room; move, mirror, remove and add furniture from a catalog of 53 decorations (new pieces are decoration only: nobody sits on them). See [Construction mode](./README.md#construction-mode).
- Undo and redo (up to 100 steps), **Discard**, **Back to automatic** (with a confirmation dialog) and **Save**, which is blocked while a seat has no way in and marks that seat on the map.
- Everything works without dragging and from the keyboard: Tab and Enter pick a piece, the arrows move it (8 px; Shift: 1 px), `E` mirrors and `Delete` removes. Changes are announced to screen readers.
- The plan is saved on the server, in `dados/planta.json`, through `POST /api/planta`, and the same plan reaches every screen on reload. It is applied on top of the automatic building: with an empty plan, the building is identical to before.
- `construir.html?demo=1`: a demo of the editor with its own example, where nothing is saved.
- Tests in `test_planta.py` and checks for the new route in `ferramentas/checar_seguranca.py`; `ferramentas/checar_planta_mapa.mjs` compares the building with and without a plan.

### Changed
- The ping-pong table sits 12 px higher, so the player at the bottom has a way through. This changes the automatic building of every office, even without a plan.

### Security
- `POST /api/planta`: `Origin` must match the server address (no fallback to the `Referer`), a session is required, JSON only (415 otherwise), a body of up to 64 KB, all-or-nothing validation (the same on read and on save), and the current `rev` (409 when another screen saved first). Writing happens under a lock, with the atomic 0600 write; the log keeps counts, never the content.
- An unreadable or invalid `planta.json` falls back to the automatic building, with one line in the log; a bad plan never takes the page down.
- Every `POST` reads its body (up to 128 KB) before answering, so a refusal reaches the client instead of a connection reset; each route keeps its own size cap.
- The ring, the scoreboard board, the logo panel and the signs cannot be edited, and nothing moved or added may cover them.

## 2026-11-06 · Social life, part 2: strike, complaints, gossip and deliveries

Commit [`5dbdc73`](https://github.com/HelbertMoura/escritorio-agentes/commit/5dbdc73).

### Added
- **Complaints and suggestions** in speech bubbles, and **gossip** by the water cooler ("Psiu…"), with no name in the bubble. They change friendships.
- **Strike** in the lounge, at most one a day: free agents sit on the floor in front of the ring holding cardboard signs, with a notice above the map and the **Atender o pedido** ("meet the demand") button. Clicking a sign does the same.
- **Deliveries**, one per demand: the pizza rider arrives by motorbike, a courier brings coffee, a cake with a candle, a new beanbag, a router, pillows, the air conditioning at 23 or a "Sexta livre aprovada!" banner with a little party. The same on every screen, drawn in pixel art and with their own sounds.
- `POST /api/social/greve/atender`, with the same rules as the other social routes.
- Tests T-G1 to T-G5 and accessibility for the strike notice.

### Changed
- **Serious mode** also pauses strikes and deliveries. Agents who are working or waiting for you never leave their desk.

## 2026-11-06 · Social life, part 1: friendships, the Ring and the weekly scoreboard

Commit [`81ba7b5`](https://github.com/HelbertMoura/escritorio-agentes/commit/81ba7b5).

### Added
- **Friendships and rivalries** for each pair of agents, decided by the server (`social.py`) and the same on every screen.
- **The Ring** in the lounge: automatic fights and **Send to the ring** from an agent's card, with a gong, a crowd, a cartoon dust cloud, sounds, the winner's banner and making up later. Only free agents take part.
- **Weekly scoreboard** (Monday to Sunday, Brasília time), with the top 3 on a board on the ring's wall, the full ranking when you click it and last week's champion. Saved in `dados/placar.json`.
- **Serious mode** in **Customize**, which pauses the whole social life.

## 2026-11-05 · Conversations, reply mode and opening hours

Commits [`0d13e25`](https://github.com/HelbertMoura/escritorio-agentes/commit/0d13e25) and [`cdec3b7`](https://github.com/HelbertMoura/escritorio-agentes/commit/cdec3b7).

### Added
- **Conversations** page (`"conversas": "ler"`, off by default): today's list (waiting for you, working, finished today) and each task's conversation read from its thread, within the daily agentes.chat budget.
- Optional **reply mode** (`"conversas": "responder"`, off by default): send messages in the day's direct conversations, with the "read and send tasks" scope, the password asked once, a 1-hour mode (8-hour cap) per browser, limits, a log without content and protection against duplicate sends.
- **Opening hours** in **Customize**, with a banner and a sign on the map, including shifts past midnight.
- Animated demo at the top of the READMEs, with a still image for "reduce motion".

### Changed
- The full-screen map now starts below the top banner, so the controls are not covered.
- Tests isolated from local files; documentation screenshots retaken.

### Removed
- The 3D model view and three.js.

## 2026-11-04 · First public release

Commit [`54c329b`](https://github.com/HelbertMoura/escritorio-agentes/commit/54c329b).

### Added
- Live pixel-art office for agentes.chat agents: a procedural map from 1 to 20 teams, agent life and sounds, approvals with the day's history, brand customization, simulation of date, time and weather, a 3D model view, photo mode and demo mode.
- Python server (standard library only), reachable only on the tailnet, with a one-time first-access code and failing closed when the user file cannot be read.
- License AGPL-3.0-or-later.
