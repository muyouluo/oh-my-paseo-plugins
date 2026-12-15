export default function register(client) {
  const light = client.addTheme({
    "id": "light",
    "name": "Antigravity Light",
    "appearance": "light",
    "colors": {
      "background": "#ffffff",
      "foreground": "#1f2024",
      "raised": "#f8f8f9",
      "control": "#edf1f7",
      "surface3": "#e0e6ef",
      "surface4": "#c8d1df",
      "sidebar": "#f9f9fa",
      "border": "#dddddf",
      "accent": "#0b57d0",
      "mutedForeground": "#545963",
      "foregroundExtraMuted": "#686f7c",
      "ring": "#1967d2"
    },
    "composer": {
      "effect": "frost",
      "snow": "#548bc6",
      "ice": "#a8ccee",
      "surface": "#ffffff",
      "edge": "#dddddf",
      "rim": "#f8f8f9",
      "crease": "#ededee",
      "speed": 1,
      "layers": 5
    }
  });
  const dark = client.addTheme({
    "id": "dark",
    "name": "Antigravity Dark",
    "appearance": "dark",
    "colors": {
      "background": "#17181b",
      "foreground": "#e8eaed",
      "raised": "#222428",
      "control": "#303237",
      "surface3": "#383b42",
      "surface4": "#50535d",
      "sidebar": "#1e1f23",
      "border": "#454951",
      "accent": "#a8c7fa",
      "mutedForeground": "#b3b9c4",
      "foregroundExtraMuted": "#9199a8",
      "ring": "#93c5fc"
    },
    "composer": {
      "effect": "frost",
      "snow": "#e2f3ff",
      "ice": "#93c5fc",
      "surface": "#24262b",
      "edge": "#454951",
      "rim": "#1e2024",
      "crease": "#303238",
      "speed": 1,
      "layers": 5
    }
  });
  return () => { dark(); light(); };
}
