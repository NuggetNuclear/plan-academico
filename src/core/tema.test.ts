import { describe, expect, it } from "vitest";
import {
  APARIENCIA_DEFECTO,
  PALETAS_RAMOS,
  PRESETS_ACENTO,
  PRESETS_SUPERFICIE,
  ajustarAcentoContraste,
  aplicarApariencia,
  auditarContrasteTema,
  derivarTokensTema,
  hexARgb,
  luminanciaRelativa,
  nivelContraste,
  normalizarApariencia,
  normalizarHex,
  ratioContraste,
  textoSobreFondo,
  type AparienciaConfig,
  type RadioEstilo,
} from "./tema";

describe("Utilidades de color WCAG 2.1", () => {
  it("convierte hex de 6 y 3 caracteres a RGB", () => {
    expect(hexARgb("#ffffff")).toEqual([255, 255, 255]);
    expect(hexARgb("#000000")).toEqual([0, 0, 0]);
    expect(hexARgb("#5b47f0")).toEqual([91, 71, 240]);
    expect(hexARgb("#abc")).toEqual([170, 187, 204]);
    expect(hexARgb("f0a")).toEqual([255, 0, 170]);
  });

  it("normaliza hex válidos y usa respaldo ante entradas inválidas", () => {
    expect(normalizarHex(" #ABC ")).toBe("#aabbcc");
    expect(normalizarHex("5B47F0")).toBe("#5b47f0");
    expect(normalizarHex("no-es-hex", "#123456")).toBe("#123456");
  });

  it("calcula luminancia relativa y ratio de contraste exactos", () => {
    expect(luminanciaRelativa("#000000")).toBeCloseTo(0, 5);
    expect(luminanciaRelativa("#ffffff")).toBeCloseTo(1, 5);
    expect(ratioContraste("#000000", "#ffffff")).toBeCloseTo(21, 2);
    expect(ratioContraste("#ffffff", "#000000")).toBeCloseTo(21, 2);
    expect(ratioContraste("#5b47f0", "#5b47f0")).toBeCloseTo(1, 5);
  });

  it("clasifica correctamente los niveles WCAG", () => {
    expect(nivelContraste(7.0)).toBe("AAA");
    expect(nivelContraste(12.5)).toBe("AAA");
    expect(nivelContraste(4.5)).toBe("AA");
    expect(nivelContraste(6.99)).toBe("AA");
    expect(nivelContraste(3.0)).toBe("AA-grande");
    expect(nivelContraste(4.49)).toBe("AA-grande");
    expect(nivelContraste(2.99)).toBe("insuficiente");
  });

  it("elige texto blanco u oscuro según mayor contraste", () => {
    expect(textoSobreFondo("#000000")).toBe("#ffffff");
    expect(textoSobreFondo("#5b47f0")).toBe("#ffffff");
    expect(textoSobreFondo("#ffffff")).toBe("#0d1020");
    expect(textoSobreFondo("#ffee00")).toBe("#0d1020");
    expect(textoSobreFondo("#00ffff")).toBe("#0d1020");
  });
});

describe("Auditoría WCAG AA en todos los presets × superficies × modos", () => {
  for (const oscuro of [false, true]) {
    const modo = oscuro ? "oscuro" : "claro";

    for (const sup of PRESETS_SUPERFICIE) {
      for (const ac of PRESETS_ACENTO) {
        it(`cumple WCAG AA (${modo} · ${sup.id} · ${ac.id})`, () => {
          const cfg: AparienciaConfig = {
            ...APARIENCIA_DEFECTO,
            superficie: sup.id,
            acento: ac.id,
          };
          const audit = auditarContrasteTema(cfg, oscuro);
          expect(audit.cumpleAA, JSON.stringify(audit.pares, null, 2)).toBe(true);
          expect(audit.minimo).toBeGreaterThanOrEqual(4.5);

          // Verifica también relaciones de malla y hover contra bg y surface
          const t = derivarTokensTema(cfg, oscuro);
          for (const token of ["--rel-prereq", "--rel-unlock", "--rel-partial", "--accent-hover"]) {
            expect(ratioContraste(t[token], t["--bg"]), `${token} vs --bg`).toBeGreaterThanOrEqual(4.5);
            expect(ratioContraste(t[token], t["--surface"]), `${token} vs --surface`).toBeGreaterThanOrEqual(4.5);
          }
        });
      }
    }
  }
});

describe("Alto contraste cumple WCAG AAA (≥ 7:1)", () => {
  for (const oscuro of [false, true]) {
    const modo = oscuro ? "oscuro" : "claro";

    for (const ac of PRESETS_ACENTO) {
      it(`cumple WCAG AAA en alto-contraste (${modo} · ${ac.id})`, () => {
        const cfg: AparienciaConfig = {
          ...APARIENCIA_DEFECTO,
          superficie: "alto-contraste",
          acento: ac.id,
        };
        const audit = auditarContrasteTema(cfg, oscuro);
        expect(audit.cumpleAAA, JSON.stringify(audit.pares, null, 2)).toBe(true);
        expect(audit.minimo).toBeGreaterThanOrEqual(7);
        expect(audit.nivelGlobal).toBe("AAA");
      });
    }
  }
});

describe("Colores personalizados extremos", () => {
  const extremos = [
    { nombre: "amarillo brillante", hex: "#ffee00" },
    { nombre: "cian neón", hex: "#00ffff" },
    { nombre: "azul marino oscuro", hex: "#0a0a33" },
    { nombre: "blanco puro", hex: "#ffffff" },
    { nombre: "negro puro", hex: "#000000" },
    { nombre: "gris medio", hex: "#808080" },
    { nombre: "verde neón", hex: "#00ff00" },
    { nombre: "rosa neón", hex: "#ff00aa" },
  ];

  for (const { nombre, hex } of extremos) {
    for (const oscuro of [false, true]) {
      const modo = oscuro ? "oscuro" : "claro";

      it(`ajusta ${nombre} (${hex}) a WCAG AA en modo ${modo}`, () => {
        for (const sup of PRESETS_SUPERFICIE) {
          const cfg: AparienciaConfig = {
            ...APARIENCIA_DEFECTO,
            acento: "personalizado",
            acentoCustom: hex,
            superficie: sup.id,
          };
          const audit = auditarContrasteTema(cfg, oscuro);
          expect(audit.cumpleAA, `${sup.id} ${modo} ${hex}`).toBe(true);
          if (sup.id === "alto-contraste") {
            expect(audit.cumpleAAA, `AAA ${modo} ${hex}`).toBe(true);
          }
        }
      });
    }
  }

  it("conserva sin cambios un acento que ya cumple contraste", () => {
    expect(ajustarAcentoContraste("#5b47f0", ["#ffffff", "#f3f2fa"], 4.5, false)).toBe("#5b47f0");
    expect(ajustarAcentoContraste("#8e80ff", ["#161827", "#0c0d16"], 4.5, true)).toBe("#8e80ff");
  });
});

describe("Aplicación DOM, paletas de ramos, radios y normalización", () => {
  it("aplica tokens inline cuando se personaliza y limpia al volver al defecto", () => {
    const props = new Map<string, string>();
    const fakeRoot = {
      style: {
        setProperty(k: string, v: string) {
          props.set(k, v);
        },
        removeProperty(k: string) {
          props.delete(k);
          return "";
        },
      },
    } as unknown as HTMLElement;

    aplicarApariencia(
      { ...APARIENCIA_DEFECTO, acento: "esmeralda", superficie: "amoled", radio: "compacto" },
      true,
      fakeRoot,
    );
    expect(props.size).toBeGreaterThan(20);
    expect(props.get("--bg")).toBe("#000000");
    expect(props.get("--radius-card")).toBe("0.45rem");

    aplicarApariencia(APARIENCIA_DEFECTO, true, fakeRoot);
    expect(props.size).toBe(0);
  });

  it("deriva todas las paletas de ramos y estilos de radio", () => {
    for (const paleta of PALETAS_RAMOS) {
      const tokens = derivarTokensTema({ ...APARIENCIA_DEFECTO, paletaRamos: paleta.id }, false);
      expect(tokens["--s1"]).toBe(paleta.claro[0]);
      expect(tokens["--s8"]).toBe(paleta.claro[7]);
    }

    const radios: RadioEstilo[] = ["suave", "clasico", "compacto"];
    const valores = radios.map((r) => derivarTokensTema({ ...APARIENCIA_DEFECTO, radio: r }, false)["--radius-card"]);
    expect(new Set(valores).size).toBe(3);
  });

  it("normaliza configuraciones parciales o corruptas con seguridad", () => {
    expect(normalizarApariencia(null)).toEqual(APARIENCIA_DEFECTO);
    expect(normalizarApariencia({ acento: "invalido", acentoCustom: "#abc", radio: "otro" })).toEqual({
      ...APARIENCIA_DEFECTO,
      acentoCustom: "#aabbcc",
    });
  });
});
