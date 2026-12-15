import styles from "./finance-industry.module.css";

export type IllustrationKind = "table" | "citation" | "scan" | "groups" | "schema" | "scripts";

const classes = styles;

export function FinanceIllustration({ kind, className = "" }: { kind: IllustrationKind; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 240 148" fill="none" aria-hidden="true" focusable="false">
      <path className={classes.illustrationFrame} d="M26 18.5h188a7.5 7.5 0 0 1 7.5 7.5v96a7.5 7.5 0 0 1-7.5 7.5H26a7.5 7.5 0 0 1-7.5-7.5V26a7.5 7.5 0 0 1 7.5-7.5Z" />
      {kind === "table" && <>
        <path className={classes.illustrationPaper} d="M45 39h95v70H45z"/><path className={classes.illustrationRule} d="M45 53h95M45 67h95M45 81h95M45 95h95M76 39v70M108 39v70"/>
        <path className={classes.illustrationSoft} d="M52 44h17v5H52zM82 58h17v5H82zM114 72h18v5h-18zM52 86h17v5H52z"/>
        <path className={classes.illustrationChartAxis} d="M155 104h40M155 104V48"/><path className={classes.illustrationConnector} d="M140 74h12"/>
        <path className={classes.illustrationChart} d="m160 91 11-12 9 5 14-23"/><circle className={classes.illustrationActive} cx="194" cy="61" r="3"/>
        <path className={classes.illustrationSoft} d="M158 112h38"/>
      </>}
      {kind === "citation" && <>
        <path className={classes.illustrationPaper} d="M51 32h74l15 15v73H51z"/><path className={classes.illustrationRule} d="M125 32v17h15M64 60h56M64 70h45M64 80h39M64 90h48"/>
        <path className={classes.illustrationSoft} d="M62 99h49v10H62z"/><path className={classes.illustrationConnector} d="M112 104h28l13-13h18"/>
        <path className={classes.illustrationCrop} d="M171 69h27v37h-27zM166 75v-6h6M193 69h6v6M166 100v6h6M193 106h6v-6"/>
        <path className={classes.illustrationRule} d="M176 81h17M176 87h13M176 93h15"/><circle className={classes.illustrationActive} cx="155" cy="91" r="3"/>
      </>}
      {kind === "scan" && <>
        <path className={classes.illustrationScanPaper} d="M51 36h138v76H51z"/><path className={classes.illustrationScanLine} d="M58 47h122M58 57h76M58 67h111M58 77h89M58 87h116M58 97h63"/>
        <path className={classes.illustrationCrop} d="M44 44v-9h10M185 35h10v9M44 103v9h10M185 112h10v-9"/>
        <path className={classes.illustrationActiveBox} d="M137 52h38v20h-38zM128 82h47v19h-47z"/><path className={classes.illustrationConnector} d="M176 62h13M176 91h13"/>
        <circle className={classes.illustrationActive} cx="189" cy="62" r="2.5"/><circle className={classes.illustrationActive} cx="189" cy="91" r="2.5"/>
      </>}
      {kind === "groups" && <>
        <path className={classes.illustrationRule} d="M42 44h52M42 58h52M42 72h52M42 86h52M42 100h52"/><path className={classes.illustrationSoft} d="M47 40h39v7H47zM47 54h31v7H47zM47 68h40v7H47zM47 82h34v7H47zM47 96h43v7H47z"/>
        <path className={classes.illustrationConnector} d="M94 44h16v14h20M94 58h16v0M94 72h16v-14M94 86h16v14h20M94 100h16v0"/>
        <path className={classes.illustrationPaper} d="M132 43h51v29h-51zM132 86h51v29h-51z"/><path className={classes.illustrationRule} d="M141 52h33M141 60h24M141 95h33M141 103h28"/>
        <circle className={classes.illustrationActive} cx="110" cy="58" r="2.5"/><circle className={classes.illustrationActive} cx="110" cy="100" r="2.5"/>
      </>}
      {kind === "schema" && <>
        <path className={classes.illustrationPaper} d="M39 38h42v46H39zM99 38h42v46H99zM159 38h42v46h-42z"/>
        <path className={classes.illustrationRule} d="M47 51h25M47 59h17M107 51h25M107 59h17M167 51h25M167 59h17"/>
        <text className={classes.illustrationFileType} x="50" y="75">CSV</text><text className={classes.illustrationFileType} x="110" y="75">PDF</text><text className={classes.illustrationFileType} x="170" y="75">XLS</text>
        <path className={classes.illustrationConnector} d="M60 84v13h49M120 84v13M180 84v13h-49M120 97v6"/><path className={classes.illustrationSchemaBrace} d="M112 105h-5v9h5M128 105h5v9h-5"/>
        <path className={classes.illustrationSoft} d="M116 107h8v5h-8z"/><circle className={classes.illustrationActive} cx="120" cy="97" r="2.5"/>
      </>}
      {kind === "scripts" && <>
        <path className={classes.illustrationPaper} d="M48 38h144v74H48z"/><path className={classes.illustrationRule} d="M48 55h144M96 55v57M144 55v57"/>
        <path className={classes.illustrationGlyph} d="m65 79 5-8 5 8m-8-3h6M110 72l-6 7 6 7M128 72l6 7-6 7M157 72h14M157 80h20M157 88h11"/>
        <path className={classes.illustrationSoft} d="M59 97h25v6H59zM106 97h27v6h-27zM155 97h24v6h-24z"/>
        <circle className={classes.illustrationActive} cx="72" cy="46" r="2"/><circle className={classes.illustrationMutedDot} cx="82" cy="46" r="2"/><circle className={classes.illustrationMutedDot} cx="92" cy="46" r="2"/>
      </>}
    </svg>
  );
}
