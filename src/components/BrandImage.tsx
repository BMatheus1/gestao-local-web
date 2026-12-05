import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "./ui/button";
import { PickerDialog } from "./ValuePicker";

export default function BrandImage({
  logo,
  onChange,
}: {
  logo: string | null;
  onChange: (image: string | null) => void;
}) {
  const [src, setSource] = useState(""),
    [error, setError] = useState("");
  const [zoom, setZoom] = useState(1),
    [x, setX] = useState(50),
    [y, setY] = useState(50);
  const [transparent, setTransparency] = useState(false);
  const image = useRef<HTMLImageElement>(null);
  useEffect(
    () => () => {
      if (src) URL.revokeObjectURL(src);
    },
    [src],
  );
  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (
      file.size > 12_000_000 ||
      !["image/png", "image/jpeg", "image/webp"].includes(file.type)
    ) {
      setError("Envie PNG, JPEG ou WebP de até 12 MB.");
      return;
    }
    setError("");
    setSource(URL.createObjectURL(file));
    setZoom(1);
    setX(50);
    setY(50);
  }
  function apply(close: () => void) {
    const source = image.current;
    if (!source?.naturalWidth || !source.naturalHeight) {
      setError("Aguarde a leitura da imagem.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 384;
    const context = canvas.getContext("2d");
    if (!context) {
      setError("Não foi possível preparar a imagem.");
      return;
    }
    const edge = Math.min(source.naturalWidth, source.naturalHeight) / zoom;
    if (!transparent) {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, 384, 384);
    }
    context.drawImage(
      source,
      ((source.naturalWidth - edge) * x) / 100,
      ((source.naturalHeight - edge) * y) / 100,
      edge,
      edge,
      0,
      0,
      384,
      384,
    );
    const result = transparent
      ? canvas.toDataURL("image/png")
      : canvas.toDataURL("image/jpeg", 0.9);
    if (result.length > 400000) {
      setError(
        "O PNG ficou grande demais. Desative o fundo transparente para otimizar como JPEG.",
      );
      return;
    }
    onChange(result);
    setSource("");
    setError("");
    close();
  }
  async function downloadIcon(size: number) {
    if (!logo) return;
    const icon = new Image();
    icon.src = logo;
    try {
      await icon.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw Error();
      const scale = Math.min(
          size / icon.naturalWidth,
          size / icon.naturalHeight,
        ),
        w = icon.naturalWidth * scale,
        h = icon.naturalHeight * scale;
      ctx.drawImage(icon, (size - w) / 2, (size - h) / 2, w, h);
      const link = document.createElement("a");
      link.href = canvas.toDataURL("image/png");
      link.download = "gestao-local-icone-" + size + ".png";
      link.click();
    } catch {
      setError("Não foi possível gerar o ícone.");
    }
  }
  return (
    <div className="brand-image">
      <PickerDialog
        title="Logo e ícone"
        trigger={(open) => (
          <Button variant="outline" type="button" onClick={open}>
            <ImagePlus size={17} />
            {logo ? "Trocar imagem" : "Selecionar imagem"}
          </Button>
        )}
      >
        {(close) => (
          <>
            <label>
              Arquivo da imagem
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={choose}
              />
            </label>
            {src && (
              <>
                <div className="crop-preview">
                  <img
                    ref={image}
                    src={src}
                    alt="Prévia do enquadramento"
                    style={{
                      objectPosition: x + "% " + y + "%",
                      transform: "scale(" + zoom + ")",
                      transformOrigin: x + "% " + y + "%",
                    }}
                    onError={() => {
                      setError("Não foi possível abrir a imagem.");
                      setSource("");
                    }}
                  />
                </div>
                <label className="switch-line">
                  <input
                    type="checkbox"
                    checked={transparent}
                    onChange={(e) => setTransparency(e.target.checked)}
                  />
                  Manter fundo transparente
                </label>
                <div className="crop-controls">
                  <label>
                    Zoom
                    <input
                      type="range"
                      min={1}
                      max={3}
                      step={0.05}
                      value={zoom}
                      onChange={(e) => setZoom(+e.target.value)}
                    />
                  </label>
                  <label>
                    Posição horizontal
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={x}
                      onChange={(e) => setX(+e.target.value)}
                    />
                  </label>
                  <label>
                    Posição vertical
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={y}
                      onChange={(e) => setY(+e.target.value)}
                    />
                  </label>
                </div>
                <Button type="button" onClick={() => apply(close)}>
                  Usar enquadramento
                </Button>
              </>
            )}
            <p role="status">{error}</p>
          </>
        )}
      </PickerDialog>
      {logo && (
        <Button variant="ghost" type="button" onClick={() => onChange(null)}>
          <Trash2 size={17} />
          Remover imagem
        </Button>
      )}
      {logo && (
        <div className="module-actions">
          <Button
            type="button"
            variant="outline"
            onClick={() => void downloadIcon(192)}
          >
            Ícone 192 px
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => void downloadIcon(512)}
          >
            Ícone 512 px
          </Button>
        </div>
      )}
      <p>
        A imagem aparece no cabeçalho e nos relatórios. O ícone da PWA instalada
        segue o manifesto do Gestão Local.
      </p>
    </div>
  );
}
