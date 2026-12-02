import { obfuscate } from './code-engine.js';

self.onmessage = ({ data }) => {
  try {
    const options = data.options || data.method || 'combined';
    const result = obfuscate(data.code, data.language, options, data.reinforce || false);
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({
      error: error?.message || 'No se pudo procesar el código. Comprueba la sintaxis y el tamaño del archivo.'
    });
  }
};
