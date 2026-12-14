import { EMOTION_WHEEL } from '../lib/moodData';

interface EmotionWheelProps {
  baseEmotion: string;
  secondaryEmotion?: string;
  tertiaryEmotion?: string;
  onChange: (next: {
    baseEmotion: string;
    secondaryEmotion?: string;
    tertiaryEmotion?: string;
  }) => void;
}

const CX = 260;
const CY = 260;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeAnnularSector(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startAngle: number,
  endAngle: number
): string {
  const p1 = polarToCartesian(cx, cy, rOuter, startAngle);
  const p2 = polarToCartesian(cx, cy, rOuter, endAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';

  if (rInner <= 0) {
    return [
      `M ${cx} ${cy}`,
      `L ${p1.x} ${p1.y}`,
      `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x} ${p2.y}`,
      'Z',
    ].join(' ');
  }

  const p3 = polarToCartesian(cx, cy, rInner, endAngle);
  const p4 = polarToCartesian(cx, cy, rInner, startAngle);
  return [
    `M ${p1.x} ${p1.y}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x} ${p2.y}`,
    `L ${p3.x} ${p3.y}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${p4.x} ${p4.y}`,
    'Z',
  ].join(' ');
}

function radialTextTransform(cx: number, cy: number, r: number, midAngle: number): string {
  const pos = polarToCartesian(cx, cy, r, midAngle);
  // Keep text readable (never upside-down)
  const norm = ((midAngle % 360) + 360) % 360;
  const rot = norm > 180 ? midAngle + 90 : midAngle - 90;
  return `translate(${pos.x}, ${pos.y}) rotate(${rot})`;
}

export function EmotionWheel({
  baseEmotion,
  secondaryEmotion,
  tertiaryEmotion,
  onChange,
}: EmotionWheelProps) {
  const baseCount = EMOTION_WHEEL.length;
  const baseSpan = 360 / baseCount; // 60 deg

  const selectedBaseObj =
    EMOTION_WHEEL.find((b) => b.label === baseEmotion) ?? null;
  const selectedRing2Obj =
    selectedBaseObj?.ring2.find((r2) => r2.label === secondaryEmotion) ?? null;

  return (
    <div className="mood-wheel-wrap">
      <svg
        viewBox="0 0 520 520"
        className="mood-wheel-svg"
        role="img"
        aria-label="Roda das Emoções em 3 elos"
      >
        {EMOTION_WHEEL.map((base, bIdx) => {
          const bStart = bIdx * baseSpan;
          const bEnd = bStart + baseSpan;
          const bMid = (bStart + bEnd) / 2;
          const isBaseSelected = baseEmotion === base.label;
          const ring2Span = baseSpan / base.ring2.length; // 10 deg

          return (
            <g key={base.id}>
              {/* Ring 1 (Inner Core) */}
              <path
                d={describeAnnularSector(CX, CY, 0, 90, bStart, bEnd)}
                fill={base.color}
                stroke="#ffffff"
                strokeOpacity={0.35}
                strokeWidth={isBaseSelected ? 2.4 : 1.2}
                opacity={baseEmotion && !isBaseSelected ? 0.45 : 1}
                style={{ cursor: 'pointer', transition: 'opacity 0.15s ease' }}
                onClick={() =>
                  onChange({
                    baseEmotion: base.label,
                    secondaryEmotion: undefined,
                    tertiaryEmotion: undefined,
                  })
                }
              />
              <text
                transform={radialTextTransform(CX, CY, 54, bMid)}
                textAnchor="middle"
                dominantBaseline="central"
                fill="#ffffff"
                fontSize="10.5"
                fontWeight="700"
                letterSpacing="0.03em"
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              >
                {base.label}
              </text>

              {/* Ring 2 (Middle) */}
              {base.ring2.map((r2, r2Idx) => {
                const r2Start = bStart + r2Idx * ring2Span;
                const r2End = r2Start + ring2Span;
                const r2Mid = (r2Start + r2End) / 2;
                const isR2Selected = isBaseSelected && secondaryEmotion === r2.label;
                const ring3Span = ring2Span / r2.ring3.length; // 5 deg

                return (
                  <g key={r2.id}>
                    <path
                      d={describeAnnularSector(CX, CY, 90, 168, r2Start, r2End)}
                      fill={base.ring2Color}
                      stroke="#ffffff"
                      strokeOpacity={0.35}
                      strokeWidth={isR2Selected ? 2 : 0.9}
                      opacity={
                        secondaryEmotion
                          ? isR2Selected
                            ? 1
                            : 0.45
                          : baseEmotion && !isBaseSelected
                            ? 0.5
                            : 0.95
                      }
                      style={{ cursor: 'pointer', transition: 'opacity 0.15s ease' }}
                      onClick={() =>
                        onChange({
                          baseEmotion: base.label,
                          secondaryEmotion: r2.label,
                          tertiaryEmotion: undefined,
                        })
                      }
                    />
                    <text
                      transform={radialTextTransform(CX, CY, 129, r2Mid)}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#ffffff"
                      fontSize="8.3"
                      fontWeight={isR2Selected ? '700' : '600'}
                      style={{ pointerEvents: 'none', userSelect: 'none' }}
                    >
                      {r2.label}
                    </text>

                    {/* Ring 3 (Outer) */}
                    {r2.ring3.map((r3Label, r3Idx) => {
                      const r3Start = r2Start + r3Idx * ring3Span;
                      const r3End = r3Start + ring3Span;
                      const r3Mid = (r3Start + r3End) / 2;
                      const isR3Selected =
                        isR2Selected && tertiaryEmotion === r3Label;

                      return (
                        <g key={`${r2.id}-${r3Idx}`}>
                          <path
                            d={describeAnnularSector(CX, CY, 168, 254, r3Start, r3End)}
                            fill={base.ring3Color}
                            stroke="#ffffff"
                            strokeOpacity={0.45}
                            strokeWidth={isR3Selected ? 2 : 0.7}
                            opacity={
                              tertiaryEmotion
                                ? isR3Selected
                                  ? 1
                                  : 0.48
                                : secondaryEmotion && !isR2Selected
                                  ? 0.55
                                  : 0.96
                            }
                            style={{ cursor: 'pointer', transition: 'opacity 0.15s ease' }}
                            onClick={() =>
                              onChange({
                                baseEmotion: base.label,
                                secondaryEmotion: r2.label,
                                tertiaryEmotion: r3Label,
                              })
                            }
                          />
                          <text
                            transform={radialTextTransform(CX, CY, 211, r3Mid)}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fill="#18181b"
                            fontSize="7.4"
                            fontWeight={isR3Selected ? '700' : '500'}
                            style={{ pointerEvents: 'none', userSelect: 'none' }}
                          >
                            {r3Label}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>

      {/* Quick-select & breadcrumb pills (accessible on mobile too) */}
      <div className="mood-wheel-breadcrumb">
        <span className="mood-crumb is-base">
          {baseEmotion || 'Selecione o humor base'}
        </span>
        {secondaryEmotion && (
          <>
            <span className="hint-text">›</span>
            <span className="mood-crumb is-r2">{secondaryEmotion}</span>
          </>
        )}
        {tertiaryEmotion && (
          <>
            <span className="hint-text">›</span>
            <span className="mood-crumb is-r3">{tertiaryEmotion}</span>
          </>
        )}
      </div>

      {selectedBaseObj && (
        <div className="mood-quick-rings">
          <div className="mood-quick-group">
            <span className="hint-text">2º Elo (opcional):</span>
            <div className="mood-quick-pills">
              {selectedBaseObj.ring2.map((r2) => (
                <button
                  key={r2.id}
                  type="button"
                  className={`mood-quick-pill ${secondaryEmotion === r2.label ? 'is-active' : ''}`}
                  onClick={() =>
                    onChange({
                      baseEmotion: selectedBaseObj.label,
                      secondaryEmotion:
                        secondaryEmotion === r2.label ? undefined : r2.label,
                      tertiaryEmotion: undefined,
                    })
                  }
                >
                  {r2.label}
                </button>
              ))}
            </div>
          </div>

          {selectedRing2Obj && (
            <div className="mood-quick-group">
              <span className="hint-text">3º Elo (opcional):</span>
              <div className="mood-quick-pills">
                {selectedRing2Obj.ring3.map((r3) => (
                  <button
                    key={r3}
                    type="button"
                    className={`mood-quick-pill ${tertiaryEmotion === r3 ? 'is-active' : ''}`}
                    onClick={() =>
                      onChange({
                        baseEmotion: selectedBaseObj.label,
                        secondaryEmotion: selectedRing2Obj.label,
                        tertiaryEmotion: tertiaryEmotion === r3 ? undefined : r3,
                      })
                    }
                  >
                    {r3}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
