// @ts-check
// TypeScript-Baseline ohne Type-Checking: schnell und unabhängig von der TypeScript-Version. Den
// Stil macht Prettier; eslint-config-prettier schaltet kollidierende Regeln ab.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';
import angularTemplate from '@angular-eslint/eslint-plugin-template';
import angularTemplateParser from '@angular-eslint/template-parser';

const NATIVE_DIALOGS = [
  { name: 'confirm', message: 'Kein window.confirm, nutze UiConfirm.' },
  { name: 'alert', message: 'Kein window.alert, nutze UiToast.' },
];
const STORAGE = 'Gerätespeicher nur über readStored/writeStored aus shared/device-storage.';

export default tseslint.config(
  { ignores: ['dist/**', '.angular/**', 'node_modules/**', 'coverage/**'] },
  {
    files: ['**/*.ts'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended, prettier],
    rules: {
      'no-undef': 'off',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      'no-restricted-globals': ['error', ...NATIVE_DIALOGS],
    },
  },
  {
    // Ein gesperrter Gerätespeicher wirft schon beim Zugriff; device-storage.ts fängt das ab.
    files: ['src/app/**/*.ts'],
    ignores: ['src/app/**/*.spec.ts', 'src/app/shared/device-storage.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...NATIVE_DIALOGS,
        { name: 'localStorage', message: STORAGE },
      ],
    },
  },
  {
    files: ['**/*.html'],
    languageOptions: { parser: angularTemplateParser },
    plugins: { '@angular-eslint/template': angularTemplate },
    rules: {
      '@angular-eslint/template/no-inline-styles': [
        'error',
        { allowNgStyle: false, allowBindToStyle: true },
      ],
      '@angular-eslint/template/no-non-null-assertion': 'error',
      '@angular-eslint/template/alt-text': 'error',
      '@angular-eslint/template/button-has-type': 'error',
      '@angular-eslint/template/label-has-associated-control': 'error',
    },
  },
);
