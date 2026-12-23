# Dots – Život v kapce vody

Starý mosazný mikroskop, kapka vody a v ní barevné tečky. Každá barva má někoho ráda a před někým utíká a víc toho
tečky neumějí. Stejně se z nich samy skládají housenky, vajíčka, planety i velryby a všechny se koukají zpátky.

**Hraj:** https://garon.cz/dots/ (jde nainstalovat jako aplikace a pak běží i bez internetu)

## Co ve hře je

- **Třicet šest kapek** v šesti krabičkách: z louže, rybníka, dřezu, moře, půdy a jedna, které se odlepil štítek.
- **Ruce ve vodě:** prstem se dá do tvorů šťouchat, k tomu je magnet, vír, kapátko, savka a štětec. Čas jde zastavit,
  zpomalit i zrychlit a kapka si zblízka prohlédnout.
- **Atlas** se dvaatřiceti druhy. Tvory třídí podle stavby těla a povahy a každý chycený v něm žije dál. Jeden druh
  sám od sebe skoro nevznikne a musí se vyrobit.
- **Recept** každé kapky: kdo koho má rád a kdo před kým utíká. Mění se za běhu, takže je hned vidět, co to s tvory udělá.
- **Šlechtění:** šest kapek vedle sebe. Ťuknutím na jednu vznikne pět dalších podobných, přetažením se dvě zkříží.
- **Třicet hlavolamů:** otoč co nejmíň karet tak, aby v kapce vzniklo, co je na lístku. Každý hlavolam má řešení,
  které našel a ověřil výpočet.
- **Pět světel:** temné pole, světlé pole, fluorescence, polarizace a rytina ze staré knihy.
- **Vlastní krabička** na uložená sklíčka. Kapka se celá vejde do odkazu a jde poslat dál i jako obrázek. Odkazy
  z minulých Dots pořád fungují.
- **Hudba** pro každou kapku jiná: melodie, tempo i nástroje vycházejí z jejího receptu. Kapela poslouchá, co se
  ve vodě děje, a tvorové mají svoje hlasy.

## Ovládání kapky

| | Myš a dotyk | Klávesnice | Ovladač |
|---|---|---|---|
| Kdo to je | ťuknout na tvora | šipky nebo `WASD` a `Mezerník` | levá páčka a `A` |
| Šťouchat, míchat | táhnout | držet `Mezerník` a šipky | držet `A` a páčka |
| Přiblížit, posunout | kolečko a pravé tlačítko, dva prsty | `+` `-` | spouště a pravá páčka |
| Vybrat nástroj, barvu | lišta dole | `1` až `6`, `C` | `LB` `RB` |
| Zastavit čas, světlo, recept | lišta dole | `P`, `L`, `R` | `Start`, `X`, `Y` |
| Zamíchat, kochat se | nabídka nahoře | `Z`, `K` | `Select` se kochá |
| Zpět, zvuk | tlačítko nahoře | `Esc`, `M` | `B` |

## Vývoj

```bash
npm install
npm run dev        # http://localhost:5178/dots/
npm test           # zákon teček, tvorové, recepty, odkazy, hlavolamy, uložené věci, zvuk a hudba
npm run typecheck
npm run build      # dist/ včetně service workeru
```

Vite a TypeScript bez frameworku. Tečky počítá a kreslí grafická karta (čisté WebGL 2), společné věci pro hry jsou ze
sdíleného kitu v `src/kit/`. Ten se tady needituje: mění se v `g92-kit` v repu `garon` a kopíruje skriptem
`g92-kit/kit/sync.sh`.

```
src/
  app.ts, stage.ts    stránky a mikroskop: co leží pod čočkou, čas, ostření
  sim/                zákon, podle kterého se tečky hýbou, a jeho výpočet na grafické kartě
  render/             čočka, pět světel a oči
  world/              recepty, kapky, kdo je kdo (pozná tvory z teček), hlavolamy, odkazy
  ui/                 stránky, štítky, knoflíky a ikonky
  audio/              nástroje, zvuky a skladby; všechno se počítá v prohlížeči, žádné nahrávky
lab/                  dílna: hledání kapek a hlavolamů, zákon ještě jednou pro procesor, ikona aplikace
```

- Všechny hlavolamy včetně řešení projde `npx tsx lab/overit.ts --jen-zname`, bez přepínače zkusí i všechny ostatní karty.
- Odkaz na kapku ze sbírky: `/dots/#p=rybicky`. Vlastní kapka je v odkazu za `#w=` a popisuje ho `src/world/link.ts`.
- Atlas, sklíčka a hlavolamy jsou v `localStorage` pod klíči `g92:dots:*`.
- V konzoli je mikroskop pod `window.dots`.

Nasazení: GitHub Actions při pushi do `main` spustí kontrolu typů, testy a build a výsledek zveřejní na GitHub Pages.

---

Součást rodiny her a appek na [garon.cz](https://garon.cz/).
