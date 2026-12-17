# Sem IA – AI Image Flagger

Extensão para Brave e Chrome (Manifest V3) que marca com um selo vermelho "IA" as imagens da página que trazem metadados de geração por inteligência artificial. Pelo popup dá para trocar entre **marcar** e **esconder** essas imagens, e ver quantas foram encontradas na página.

Download: https://lucarmanelli.com.br/downloads/sem-ia-extension-v0.1.0.zip

## O que a v0.1.0 detecta

- C2PA / JUMBF, quando o manifesto declara origem gerada por IA (`trainedAlgorithmicMedia`, `c2pa.ai_generative`).
- XMP `Iptc4xmpExt:DigitalSourceType` com `trainedAlgorithmicMedia` ou `compositeWithTrainedAlgorithmicMedia`.
- Chunks de texto PNG: `parameters` (Stable Diffusion / A1111), `prompt` e `workflow` (ComfyUI), `Dream` e `sd-metadata` (InvokeAI), Software NovelAI.
- Nomes de geradores nos metadados EXIF/XMP: Midjourney, DALL-E, OpenAI, Stable Diffusion, NovelAI, Firefly, Imagen, "Made with Google AI", SynthID.

Imagens com menos de 64 px são ignoradas. "Adobe Photoshop" sozinho não conta como IA.

## Instalação (Brave e Chrome)

1. Baixe o zip e descompacte em uma pasta.
2. Abra `chrome://extensions` (Chrome) ou `brave://extensions` (Brave).
3. Ative o **Modo do desenvolvedor**.
4. Clique em **Carregar sem compactação** e escolha a pasta onde está o `manifest.json`.

O Chrome e o Brave não instalam extensões direto de um link; por isso é preciso carregar a pasta descompactada.

## Ainda não incluído

- Análise de padrões de pixels e ruído de modelos de difusão (planejada para uma versão futura).
- Decodificador real de SynthID (não é público); só menções a SynthID nos metadados.
- Vídeos.
- Imagens de fundo definidas por CSS.
- Ocultar threads de respostas caça-engajamento no X.

Imagens de IA sem metadados (removidos ou nunca gravados) não são detectadas.

## Testes

```
node test/detect.test.js
```

## Licença

MIT © 2026 Lucas Armanelli
