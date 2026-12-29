// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  TutorialGuia,
  acotarPaso,
  claveTutorial,
  debeAutoAbrir,
  marcarTutorialVisto,
  reiniciarTutorialVisto,
  tutorialVisto,
  type PasoTutorial,
} from "./TutorialGuia";

const PASOS_DEMO: PasoTutorial[] = [
  {
    titulo: "Elige tus ramos",
    descripcion: "Selecciona los cursos que planeas inscribir este semestre.",
    accionSugerida: "Usa el botón Próximo sem. para precargar tu avance.",
  },
  {
    titulo: "Compara combinaciones",
    descripcion: "Recorre los horarios sin topes y fija tus secciones favoritas.",
  },
  {
    titulo: "Guarda tu elección",
    descripcion: "Conserva la combinación elegida para consultarla cuando quieras.",
  },
];

let root: Root;
let host: HTMLDivElement;

function crearLocalStorageMemoria(): Storage {
  const mapa = new Map<string, string>();
  return {
    get length() {
      return mapa.size;
    },
    clear() {
      mapa.clear();
    },
    getItem(clave: string) {
      return mapa.has(clave) ? mapa.get(clave)! : null;
    },
    key(indice: number) {
      return [...mapa.keys()][indice] ?? null;
    },
    removeItem(clave: string) {
      mapa.delete(clave);
    },
    setItem(clave: string, valor: string) {
      mapa.set(clave, String(valor));
    },
  };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("localStorage", crearLocalStorageMemoria());
  document.documentElement.lang = "es";
  document.body.innerHTML = "";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root?.unmount());
  vi.unstubAllGlobals();
});

function botonPorTexto(texto: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (b) => b.textContent?.trim() === texto,
  );
}

describe("lógica de estado y acotado de TutorialGuia", () => {
  it("acota índices de paso dentro de los límites válidos", () => {
    expect(acotarPaso(-5, 3)).toBe(0);
    expect(acotarPaso(0, 3)).toBe(0);
    expect(acotarPaso(1, 3)).toBe(1);
    expect(acotarPaso(2, 3)).toBe(2);
    expect(acotarPaso(99, 3)).toBe(2);
    expect(acotarPaso(1.9, 3)).toBe(1);
    expect(acotarPaso(Number.NaN, 3)).toBe(0);
    expect(acotarPaso(2, 0)).toBe(0);
  });

  it("persiste y consulta el estado visto bajo notas.v1.tutorial.<id>", () => {
    expect(claveTutorial("horarios")).toBe("notas.v1.tutorial.horarios");
    expect(tutorialVisto("horarios")).toBe(false);
    expect(debeAutoAbrir("horarios", true, 3)).toBe(true);
    expect(debeAutoAbrir("horarios", false, 3)).toBe(false);
    expect(debeAutoAbrir("horarios", true, 0)).toBe(false);

    marcarTutorialVisto("horarios");
    expect(localStorage.getItem("notas.v1.tutorial.horarios")).toBe("1");
    expect(tutorialVisto("horarios")).toBe(true);
    expect(debeAutoAbrir("horarios", true, 3)).toBe(false);

    reiniciarTutorialVisto("horarios");
    expect(tutorialVisto("horarios")).toBe(false);
    expect(debeAutoAbrir("horarios", true, 3)).toBe(true);
  });
});

describe("componente TutorialGuia", () => {
  it("se abre automáticamente solo en la primera visita y guarda visto al saltar", async () => {
    await act(async () =>
      root.render(
        createElement(TutorialGuia, {
          id: "horarios",
          titulo: "Cómo armar tu horario",
          pasos: PASOS_DEMO,
        }),
      ),
    );

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute("aria-modal")).toBe("true");
    expect(dialog?.textContent).toContain("Paso 1 de 3");
    expect(dialog?.textContent).toContain("Elige tus ramos");
    expect(dialog?.textContent).toContain("Sugerencia:");

    await act(async () => botonPorTexto("Saltar")!.click());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(localStorage.getItem("notas.v1.tutorial.horarios")).toBe("1");

    // Al volver a montar, no se abre automáticamente.
    await act(async () => root.unmount());
    root = createRoot(host);
    await act(async () =>
      root.render(
        createElement(TutorialGuia, {
          id: "horarios",
          titulo: "Cómo armar tu horario",
          pasos: PASOS_DEMO,
        }),
      ),
    );
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("respeta autoAbrir=false y permite abrir y repetir desde el botón", async () => {
    await act(async () =>
      root.render(
        createElement(TutorialGuia, {
          id: "malla",
          titulo: "Guía de malla",
          pasos: PASOS_DEMO,
          etiquetaBoton: "Abrir guía",
          autoAbrir: false,
        }),
      ),
    );

    expect(document.querySelector('[role="dialog"]')).toBeNull();

    const trigger = botonPorTexto("Abrir guía");
    expect(trigger).toBeDefined();
    await act(async () => trigger!.click());
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Paso 1 de 3");

    // Avanzar hasta el final y terminar con Entendido.
    await act(async () => botonPorTexto("Siguiente")!.click());
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Paso 2 de 3");
    await act(async () => botonPorTexto("Siguiente")!.click());
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Paso 3 de 3");
    expect(botonPorTexto("Saltar")).toBeUndefined();

    await act(async () => botonPorTexto("Entendido")!.click());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(tutorialVisto("malla")).toBe(true);

    // Repetir el tutorial reinicia en el paso 1.
    await act(async () => botonPorTexto("Abrir guía")!.click());
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Paso 1 de 3");
  });

  it("navega con ArrowLeft/ArrowRight sin salirse de rango y cierra con Escape", async () => {
    await act(async () =>
      root.render(
        createElement(TutorialGuia, {
          id: "plan",
          titulo: "Guía de planificación",
          pasos: PASOS_DEMO,
        }),
      ),
    );

    // ArrowLeft en el primer paso mantiene paso 1.
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    });
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Paso 1 de 3");

    // ArrowRight avanza hasta el último y queda acotado en paso 3.
    for (let i = 0; i < 5; i++) {
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      });
    }
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Paso 3 de 3");

    // ArrowLeft retrocede al paso 2.
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    });
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Paso 2 de 3");

    // Escape cierra y marca como visto.
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(tutorialVisto("plan")).toBe(true);
  });

  it("cumple las reglas de accesibilidad de axe-core abierto y cerrado", async () => {
    await act(async () =>
      root.render(
        createElement(
          "main",
          null,
          createElement("h1", null, "Vista de prueba"),
          createElement(TutorialGuia, {
            id: "a11y",
            titulo: "Guía accesible",
            pasos: PASOS_DEMO,
          }),
        ),
      ),
    );

    const abiertoRes = await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } });
    expect(abiertoRes.violations).toEqual([]);

    await act(async () => botonPorTexto("Saltar")!.click());
    const cerradoRes = await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } });
    expect(cerradoRes.violations).toEqual([]);
  });
});
