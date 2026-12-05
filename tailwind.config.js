/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        night: "#07111f",
        ink: "#102033",
        pine: "#163528",
        gold: "#f0d48a",
        golddeep: "#c7963e",
        cran: "#a5283d",
        cream: "#f7f1e6",
        ice: "#d7e8f6",
        mist: "#9eb0c6",
      },
      fontFamily: {
        display: ["Cormorant Garamond", "Georgia", "serif"],
        sans: ["Manrope", "system-ui", "sans-serif"],
      },
      boxShadow: {
        glow: "0 0 40px rgba(240, 212, 138, 0.18)",
        card: "0 20px 50px rgba(0, 0, 0, 0.28)",
      },
    },
  },
  plugins: [],
};
