/** Turns a drawing on the page into a PNG picture, dark on white for a report. */

const PRINT_STYLE = `
  text { font: 14px "Atkinson Hyperlegible Mono", ui-monospace, monospace; fill: #111111; }
  .flow-label { font-weight: 700; }
  .flow-shape { fill: #ffffff; stroke: #111111; stroke-width: 1.5; }
  .flow-line { fill: none; stroke: #111111; stroke-width: 1.5; }
  .flow-arrow { fill: #111111; }
`;
const SCALE = 2;

export async function svgToPng(svg: SVGSVGElement): Promise<Blob> {
  const { width, height } = svg.viewBox.baseVal;
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("width", String(width));
  copy.setAttribute("height", String(height));
  copy.removeAttribute("style");
  const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
  style.textContent = PRINT_STYLE;
  copy.prepend(style);

  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    new XMLSerializer().serializeToString(copy),
  )}`;
  await image.decode();

  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * SCALE);
  canvas.height = Math.ceil(height * SCALE);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The browser cannot draw the picture.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The picture is empty."))),
      "image/png",
    );
  });
}
