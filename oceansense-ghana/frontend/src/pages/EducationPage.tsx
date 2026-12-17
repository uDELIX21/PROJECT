import React, { useState } from "react";
import {
  BookOpen,
  Droplets,
  FlaskConical,
  Globe,
  ShieldCheck,
  Thermometer,
  Waves,
  Wind,
} from "lucide-react";

const QUIZ_QUESTIONS = [
  {
    q: "1. Does a single low seawater pH reading prove long-term ocean acidification?",
    options: [
      "Yes, one reading is enough proof.",
      "No — multi-season validated trends and calibrated methods are required.",
    ],
    correct: 1,
    explanation:
      "Correct! Short-term coastal fluctuations (tides, upwelling, runoff) shift pH daily. Confirming UN SDG 14.3 acidification requires long-term validated time series.",
  },
  {
    q: "2. What is the typical surface pH range of healthy tropical ocean water?",
    options: ["4.5 – 5.5", "8.0 – 8.2", "10.0 – 11.0"],
    correct: 1,
    explanation:
      "Correct! Seawater is slightly alkaline around pH 8.0–8.2; acidification lowers it toward 7.8–7.9, reducing carbonate ions needed by shellfish.",
  },
  {
    q: "3. Which dissolved oxygen (DO) level triggers a coastal low-oxygen stress screening alert?",
    options: ["Below 4.0 mg/L", "Above 6.5 mg/L", "Exactly 35 PSU"],
    correct: 0,
    explanation:
      "Correct! Dissolved oxygen below 4.0 mg/L stresses coastal fish and benthic organisms and warrants closer review (conventional hypoxia occurs below 2.0 mg/L).",
  },
  {
    q: "4. What happens to carbonate ions (CO₃²⁻) and aragonite saturation (Ω) as seawater absorbs more CO₂?",
    options: [
      "Both CO₃²⁻ and Ω increase, speeding up shell growth.",
      "CO₃²⁻ and Ω decrease, making shell calcification harder for oysters and corals.",
      "Carbonate chemistry is unaffected by atmospheric CO₂.",
    ],
    correct: 1,
    explanation:
      "Correct! Dissolved CO₂ reacts with water and carbonate ions (CO₃²⁻) to form bicarbonate (HCO₃⁻), lowering pH and aragonite saturation state (Ω_arag).",
  },
];

export const EducationPage: React.FC = () => {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
          Public Scientific Literacy
        </p>
        <h1 className="mt-1.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-navy-900">
          Understanding SDG 14, Ocean Acidification &amp; Marine Water Quality
        </h1>
        <p className="mt-2 max-w-3xl text-sm sm:text-base text-slate-600 leading-relaxed">
          Educational background provided to help students, coastal communities, and decision-makers
          interpret marine environmental concepts accurately. This content does not substitute for
          actual validated monitoring measurements.
        </p>
        <div className="mt-5 grid gap-3 border-t border-slate-200 pt-5 sm:grid-cols-4">
          <div className="rounded-lg bg-slate-50 px-3.5 py-2.5 border border-slate-200">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Surface Seawater pH</div>
            <div className="mt-0.5 text-base font-bold tabular-nums text-teal-800">8.0 – 8.2</div>
          </div>
          <div className="rounded-lg bg-slate-50 px-3.5 py-2.5 border border-slate-200">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Coastal Salinity</div>
            <div className="mt-0.5 text-base font-bold tabular-nums text-ocean-700">34.5 – 35.5 PSU</div>
          </div>
          <div className="rounded-lg bg-slate-50 px-3.5 py-2.5 border border-slate-200">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Gulf of Guinea Temp</div>
            <div className="mt-0.5 text-base font-bold tabular-nums text-navy-900">24.0 – 30.0 °C</div>
          </div>
          <div className="rounded-lg bg-slate-50 px-3.5 py-2.5 border border-slate-200">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Low-Oxygen Stress Screening</div>
            <div className="mt-0.5 text-base font-bold tabular-nums text-amber-700">&lt; 4.0 mg/L DO</div>
          </div>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm flex flex-col">
          <img src="/images/learn-sdg14.jpg" alt="SDG 14 Life Below Water coastal ecosystem" className="h-48 w-full object-cover" />
          <div className="p-6 space-y-3 flex-1">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ocean-100 text-ocean-700">
              <Globe className="h-5 w-5" strokeWidth={2} />
            </div>
            <h2 className="text-lg font-bold text-navy-900">
              What is SDG 14 (Life Below Water)?
            </h2>
          </div>
          <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
            United Nations Sustainable Development Goal 14 aims to conserve and sustainably use the
            oceans, seas, and marine resources for sustainable development. In Ghana, where coastal
            fisheries support food security, nutrition, and livelihoods, key targets include:
          </p>
          <ul className="list-disc pl-5 text-sm text-slate-700 space-y-1">
            <li><strong>Target 14.1:</strong> Reduce marine pollution from land-based activities</li>
            <li><strong>Target 14.3:</strong> Minimize and address ocean acidification</li>
            <li><strong>Target 14.4:</strong> Regulate harvesting and end overfishing</li>
            <li><strong>Target 14.a:</strong> Increase scientific knowledge and research capacity</li>
          </ul>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm flex flex-col">
          <img src="/images/learn-acidification.jpg" alt="Ocean acidification CO2 chemistry diagram" className="h-48 w-full object-contain bg-slate-50 border-b border-slate-100" />
          <div className="p-6 space-y-3 flex-1">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-700">
              <FlaskConical className="h-5 w-5" strokeWidth={2} />
            </div>
            <h2 className="text-lg font-bold text-navy-900">
              Ocean Acidification &amp; CO₂ Chemistry
            </h2>
          </div>
          <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
            Ocean acidification refers to the long-term decrease in seawater pH caused primarily by
            the ocean absorbing excess atmospheric carbon dioxide (CO₂).
          </p>
          <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
            Dissolved CO₂ forms carbonic acid (H₂CO₃), releasing hydrogen ions (H⁺) and reducing
            carbonate ions (CO₃²⁻) needed by shellfish to build shells. Seawater remains slightly
            alkaline (around pH 8.0–8.2), not acidic below pH 7, but declining pH alters carbonate
            chemistry.
          </p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
            <Droplets className="h-5 w-5" strokeWidth={2} />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-navy-900">
              Core Water-Quality Parameters
            </h2>
            <p className="text-sm text-slate-600">
              Why pH, temperature, salinity, and dissolved oxygen are tracked together
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 space-y-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-100 text-teal-800">
                <Droplets className="h-4 w-4" strokeWidth={2} />
              </span>
              <h3 className="text-base font-bold text-navy-900">Water pH</h3>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed">
              Measures hydrogen ion activity. Shifts in coastal pH reflect CO₂ uptake, biological
              respiration, upwelling, or runoff—requiring repeated calibrated readings over time.
            </p>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
                <Thermometer className="h-4 w-4" strokeWidth={2} />
              </span>
              <h3 className="text-base font-bold text-navy-900">Temperature (°C)</h3>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed">
              Controls metabolic rates of marine organisms, gas solubility (warmer water holds less
              dissolved oxygen), and seasonal upwelling along the Gulf of Guinea.
            </p>
          </div>

          <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-800">
                <Waves className="h-4 w-4" strokeWidth={2} />
              </span>
              <h3 className="text-base font-bold text-navy-900">Salinity (PSU)</h3>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed">
              Indicates dissolved salt concentration in Practical Salinity Units. Lagoons and
              estuaries experience freshwater dilution from rivers and rainfall, altering buffering.
            </p>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800">
                <Wind className="h-4 w-4" strokeWidth={2} />
              </span>
              <h3 className="text-base font-bold text-navy-900">Dissolved Oxygen</h3>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed">
              Essential (mg/L) for fish and benthic life. Excess nutrient pollution or organic waste
              triggers oxygen depletion (low-oxygen stress below 4 mg/L; conventional hypoxia below 2 mg/L), stressing coastal ecosystems.
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm flex flex-col">
          <img src="/images/learn-pollution.jpg" alt="Marine plastic pollution vs healthy mangrove estuary" className="h-48 w-full object-cover" />
          <div className="p-6 space-y-3 flex-1">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <BookOpen className="h-5 w-5" strokeWidth={2} />
            </div>
            <h2 className="text-lg font-bold text-navy-900">
              How Marine Pollution Affects Ecosystems
            </h2>
          </div>
          <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
            Marine plastic debris entangles wildlife and breaks down into microplastics ingested by
            fish and invertebrates. Oil spills coat shorelines and gills, while untreated wastewater
            and agricultural runoff introduce excess nutrients and pathogens that degrade coastal
            nursery habitats such as mangroves, estuaries, and lagoons.
          </p>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm flex flex-col">
          <img src="/images/learn-monitoring.jpg" alt="Marine researcher deploying multiparameter water quality sonde" className="h-48 w-full object-cover" />
          <div className="p-6 space-y-3 flex-1">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <ShieldCheck className="h-5 w-5" strokeWidth={2} />
            </div>
            <h2 className="text-lg font-bold text-navy-900">
              Why Reliable Monitoring &amp; Provenance Matter
            </h2>
          </div>
          <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
            Effective marine policy depends on verifiable data. Recording the exact instrument,
            measurement method, units, coordinates, and validation status prevents unverified or
            simulated figures from being mistaken for peer-reviewed environmental evidence.
          </p>
          </div>
        </div>
      </div>

      {/* Ghana Marine Challenges & Citizen Conservation */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
          <h2 className="text-lg font-bold text-navy-900">
            Ghanaian Marine Environmental Challenges
          </h2>
          <ul className="list-disc pl-5 text-sm text-slate-700 space-y-1.5">
            <li><strong>Coastal Plastic &amp; Lagoon Runoff:</strong> Heavy rainfall washes urban plastics and untreated nutrients into estuaries at Jamestown, Korle Lagoon, and Tema.</li>
            <li><strong>Artisanal Fisheries Pressure:</strong> Warming sea surface temperatures and overharvesting strain small pelagic stocks along Central and Western regions.</li>
            <li><strong>Harbour &amp; Vessel Discharges:</strong> Port traffic near Tema and Takoradi requires ongoing monitoring for oil sheen and turbidity spikes.</li>
          </ul>
        </div>

        <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-6 shadow-sm space-y-3">
          <h2 className="text-lg font-bold text-navy-900">
            How Citizens Can Contribute
          </h2>
          <ul className="list-disc pl-5 text-sm text-slate-700 space-y-1.5">
            <li><strong>Report Incidents with Evidence:</strong> Log plastic surges, fish kills, or oil slicks with GPS coordinates and photos on <em>Report Incident</em>.</li>
            <li><strong>Join Community Cleanups:</strong> Coordinate shoreline audits and share field observations in the <em>Community</em> hub.</li>
            <li><strong>Respect Data Provenance:</strong> Support open scientific literacy by distinguishing verified measurements from unreviewed or simulated records.</li>
          </ul>
        </div>
      </div>

      {/* Interactive Marine Literacy Self-Check */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
            Interactive Self-Check
          </p>
          <h2 className="mt-1 text-lg sm:text-xl font-bold text-navy-900">
            Test Your SDG 14 &amp; Water-Quality Literacy
          </h2>
        </div>

        <div className="space-y-4">
          {QUIZ_QUESTIONS.map((item, qIdx) => {
            const picked = answers[qIdx];
            const isCorrect = picked === item.correct;
            return (
              <div key={qIdx} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
                <div className="text-sm font-bold text-navy-900">{item.q}</div>
                <div className="flex flex-wrap gap-2">
                  {item.options.map((opt, oIdx) => (
                    <button
                      key={oIdx}
                      type="button"
                      onClick={() => setAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                        picked === oIdx
                          ? oIdx === item.correct
                            ? "border-emerald-500 bg-emerald-100 text-emerald-950"
                            : "border-red-400 bg-red-100 text-red-950"
                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
                {picked !== undefined && (
                  <div
                    className={`rounded-lg px-3 py-2 text-xs font-medium ${
                      isCorrect
                        ? "bg-emerald-50 text-emerald-900 border border-emerald-200"
                        : "bg-amber-50 text-amber-950 border border-amber-200"
                    }`}
                  >
                    {isCorrect ? item.explanation : "Not quite—try another option to see the scientific explanation."}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
