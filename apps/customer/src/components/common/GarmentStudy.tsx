/** A labelled design study for the archive and products with no supplied image. */
export function GarmentStudy({ title }: { title: string }) {
  const tee = /t-?shirt|tee\b/i.test(title) && !/overshirt/i.test(title);
  const dress = /dress/i.test(title);
  const wrap = /wrap/i.test(title);
  const long = /trench|coat/i.test(title);
  const lapel = long || /blazer/i.test(title);
  const hem = long ? 331 : 271;
  const body = tee
    ? 'M125 94Q150 118 175 94L218 110L249 159 211 182 198 157 201 274H99L102 157 89 182 51 159 82 110Z'
    : dress
      ? 'M121 56Q150 77 179 56L196 64Q178 105 188 124L173 166 209 332Q150 342 91 332L127 166 112 124Q122 105 104 64Z'
      : `M126 72H174L216 92 232 253 205 258 190 133 199 ${hem}H101L110 133 95 258 68 253 84 92Z`;
  return (
    <div className="garment-study" role="img" aria-label={title + ' · Design illustration'}>
      <svg viewBox="0 0 300 380" fill="none" stroke="currentColor" strokeWidth="1.15" aria-hidden="true">
        <path d="M12 28V12H28M272 12H288V28M288 352V368H272M28 368H12V352" />
        <path d="M150 19V361M30 192H270" strokeDasharray="2 4" opacity=".45" />
        <ellipse cx="150" cy="190" rx="136" ry="51" transform="rotate(-32 150 190)" stroke="var(--color-fuchsia)" strokeWidth="2.5" />
        <path d={body} fill="var(--paper)" strokeWidth="2" />
        {tee ? <>
          <path d="M118 97Q150 132 182 97M82 110L102 157M218 110L198 157M100 267H200M55 153L93 175M245 153L207 175"/>
          <path d="M105 158L120 180M195 158L181 180M134 270L124 239M160 270L177 203" opacity=".38"/>
        </> : dress ? <>
          <path d="M121 56Q150 103 179 56M127 166H173M119 130L145 142M181 130L155 142M139 166L119 331M161 166L180 331"/>
          <path d={wrap ? 'M121 56L180 146 127 166 188 331M175 67L112 124' : 'M150 79V332M127 166L144 126M173 166L156 126'}/>
        </> : <>
          <path d={lapel ? 'M126 72L150 157 174 72M126 72L106 95 126 101 112 110 150 157 188 110 174 101 194 95 174 72' : 'M126 72L150 105 174 72M126 72L116 105 133 98 150 105 167 98 184 105 174 72'}/>
          <path d={`M150 ${lapel ? 157 : 105}V${hem}M110 133L98 89M190 133L202 89M69 242L96 247M231 242L204 247M104 ${hem-6}H196`} />
          <path d="M112 189L138 186V208L112 211ZM162 186L188 189V211L162 208Z"/>
          {[166,189,212,235].map(y => <circle key={y} cx="155" cy={y} r="1.5" fill="currentColor"/>)}
        </>}
        <path stroke="var(--color-fuchsia)" strokeWidth="2" d="M26 110H57M26 115H46M243 286H274M254 291H274" />
      </svg>
      <span>VIDEYA / DESIGN STUDY</span>
    </div>
  );
}
