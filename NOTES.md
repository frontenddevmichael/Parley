# Parley UI overhaul, Phase 1 + 2 (cumulative)

Install:
  npm i @phosphor-icons/react @fontsource-variable/geist @number-flow/react
  npm rm lucide-react
(`motion`, `recharts`, `tailwindcss` v4 already in your project.)

Drop `src/` over yours (all changes are presentation only; no Convex logic touched).

- Icons: all lucide imports now point at `@/components/icons` (Phosphor, light weight). Change weight/family in that one file.
- Type: Geist Variable, one step lighter app-wide via Tailwind v4 `@theme` weights (normal 300, medium 400, semibold 500).
- Borders: hairline rings, dividers, dashed boxes removed. Depth = `--sh-*` shadow scale. Dark mode uses lightness + faint top highlight.
- Fixed: `--accent` was #fafafa (invisible focus ring / text in light mode). Now ink; added `--ok/--info` + soft variants; Chip gained `success` and `info` tones.
- Smaller cards: padding 24 -> 18, radii tightened, light canvas now #f5f5f6 so white cards read without borders.
- Motion: `components/motion/Reveal.tsx` exports `Stagger`, `Reveal`, `BlurFade` (mount-only, reduced-motion safe). Not applied to screens yet (Phase 2).
- Contrast: --text-3 darkened so thin small text stays legible.
- Left for Phase 2: chart grid/tooltip still use --hairline (charts get rebuilt).

## Phase 2
- Fixed my Phase 1 bug: `.card` was unlayered CSS, so utilities (hover:shadow, p-4) could not override it. Now in `@layer components`.
- New: `components/charts/ChartKit.tsx` (TrendChart area+crosshair, Spark, Donut with hatch segments, HoursBars, shadow-only tooltip), `ui/KpiCard.tsx` (NumberFlow numerals + sparkline), `ui/Segmented.tsx` (sliding pill). `.hatch` utility class for monochrome remainder bars.
- Overview + Insights rebuilt (same Convex queries/logic): compact KPI cards, area chart, donuts, hatched bars, staggered blur-fade reveals.
- AppShell: grouped sidebar (Essentials / Analyze) with staggered reveal, duotone active icon, icons on bot sub-nav, raised search pill (header + sidebar), hatched usage bar, blur-fade page transition keyed on route.
- Not available from your data, so not faked: KPI delta chips (no previous-period query). If you add a previous-period field to `insights.overview`, the cards can show +/-%.
- Check: pages using full-height layouts (Inbox, Sandbox) now sit inside the page-transition wrapper div.
