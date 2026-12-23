# Opening soon page: approved mock

The scene the owner approved on 2026-12-22, for [the design](2026-12-22-opening-soon-design.md). It fixes the composition,
colours and timing, not the code: class names, markup and token names are the builder's. To view it, save the block as an
`.html` file. Add `data-theme="dark"` to `<html>` for the dark theme. Without Manrope installed, the font falls back.

```html
<!doctype html>
<html lang="en" data-theme="light">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Opening soon</title>
    <style>
      * {
        box-sizing: border-box;
        margin: 0;
      }
      :root {
        --canvas: light-dark(#f4f4f2, #121413);
        --surface: light-dark(#ffffff, #1b1e1c);
        --ink: light-dark(#161616, #ededea);
        --muted: light-dark(#5d5d5d, #a3a7a4);
        --line: light-dark(#dcdcd8, #2e3330);
        --accent: light-dark(#2f5d50, #8cc2b0);
        --wall: light-dark(#dcdcd8, #121413);
        --light: light-dark(#ffffff, #2e3330);
        --floor: light-dark(#c6c6c1, #1b1e1c);
        --doorway: light-dark(#ffffff, #ededea);
        --leaf: light-dark(#161616, #1b1e1c);
        --handle: light-dark(#f4f4f2, #ededea);
      }
      [data-theme="light"] {
        color-scheme: light;
      }
      [data-theme="dark"] {
        color-scheme: dark;
      }
      body {
        font:
          450 1.0625rem/1.6 "Manrope Variable",
          Manrope,
          sans-serif;
        color: var(--ink);
      }

      /* --axis: lamp centre, measured from the text's left edge. --slope: how fast the light widens.
   The text starts where the light has become wide enough for the name. */
      .scene {
        --name: min(clamp(3rem, 1.5rem + 5vw, 6rem), 11svh);
        --axis: calc(var(--name) * 1.95);
        --gutter: 6rem;
        --lamp: 1.1rem;
        --lamp-h: 3.2rem;
        --slope: 1;
        --door-w: clamp(14rem, 24vw, 22rem);
        --door-r: 11vw;
        position: relative;
        min-height: 100svh;
        display: grid;
        grid-template-rows: 1fr 19svh;
        overflow: hidden;
        background: var(--wall);
      }
      .wall {
        position: relative;
        overflow: hidden;
        display: grid;
        grid-template-columns: 1fr var(--door-w);
        gap: 6rem;
        align-items: end;
        padding: 0 var(--door-r) 0 var(--gutter);
      }
      .lamp {
        position: absolute;
        top: 0;
        left: calc(var(--gutter) + var(--axis) - var(--lamp));
        width: calc(var(--lamp) * 2);
        height: var(--lamp-h);
        background: var(--ink);
      }
      .beam {
        --h: 80rem;
        position: absolute;
        top: var(--lamp-h);
        height: var(--h);
        background: var(--light);
        left: calc(
          var(--gutter) + var(--axis) - var(--lamp) - var(--h) * var(--slope)
        );
        width: calc(var(--lamp) * 2 + var(--h) * var(--slope) * 2);
        clip-path: polygon(
          calc(50% - var(--lamp)) 0,
          calc(50% + var(--lamp)) 0,
          100% 100%,
          0 100%
        );
      }
      .copy {
        position: relative;
        width: 26rem;
        max-width: 100%;
        display: grid;
        gap: 1.5rem;
        padding-bottom: 2.25rem;
        padding-top: calc(
          var(--lamp-h) + (var(--axis) + 1.5rem - var(--lamp)) / var(--slope)
        );
      }
      h1 {
        font-size: var(--name);
        font-weight: 600;
        letter-spacing: -0.035em;
        line-height: 0.95;
      }
      .status {
        font-size: 1.25rem;
        font-weight: 700;
        line-height: 1.35;
      }
      .headline,
      .note {
        margin-top: 0.5rem;
        text-wrap: pretty;
      }
      .note {
        color: var(--muted);
      }
      .action {
        display: inline-flex;
        min-height: 44px;
        align-items: center;
        margin-top: 1rem;
        font-weight: 700;
        color: var(--accent);
        text-decoration: underline 1.5px;
        text-underline-offset: 6px;
      }
      .door {
        position: relative;
        height: 62svh;
        background: var(--doorway);
        outline: 1.5px solid var(--ink);
        perspective: 1500px;
        perspective-origin: 30% 50%;
      }
      .leaf {
        position: absolute;
        inset: 0;
        background: var(--leaf);
        transform-origin: right;
        transform: rotateY(-62deg);
      }
      .leaf::after {
        content: "";
        position: absolute;
        left: 7%;
        top: 52%;
        width: 5%;
        height: 1.2%;
        background: var(--handle);
      }
      .floor {
        position: relative;
        background: var(--floor);
      }
      .spill {
        --l: calc(100% - var(--door-r) - var(--door-w));
        position: absolute;
        inset: 0;
        background: var(--light);
        clip-path: polygon(
          var(--l) 0,
          calc(var(--l) + var(--door-w) * 0.55) 0,
          calc(var(--l) - var(--door-w) * 0.05) 100%,
          calc(var(--l) - var(--door-w) * 1.5) 100%
        );
      }
      .language {
        position: absolute;
        z-index: 1;
        top: 1.5rem;
        right: var(--gutter);
        min-height: 44px;
        display: inline-flex;
        align-items: center;
        font-weight: 600;
      }

      @media (width < 1024px) {
        .scene {
          --name: clamp(2.75rem, 1.5rem + 6.5vw, 4.5rem);
          --gutter: 1.25rem;
          --door-w: 9rem;
          --door-r: 2.5rem;
          grid-template-rows: 1fr 7rem;
        }
        .wall {
          grid-template-columns: minmax(0, 1fr);
          gap: 0;
          padding-right: 1.25rem;
        }
        .copy {
          gap: 1.25rem;
          padding-bottom: 1.5rem;
        }
        .text {
          max-width: 17.5rem;
        }
        .door {
          justify-self: end;
          width: var(--door-w);
          height: 11.5rem;
          margin-right: 1.25rem;
        }
        .language {
          top: 0.75rem;
        }
      }

      /* One clock for the lamp, the door and the light on the floor. The resting state above is the finished scene. */
      @media (prefers-reduced-motion: no-preference) {
        .beam,
        .leaf,
        .spill {
          animation: 2.6s 0.5s cubic-bezier(0.16, 1, 0.3, 1) backwards;
        }
        .beam {
          animation-name: beam;
        }
        .leaf {
          animation-name: leaf;
        }
        .spill {
          animation-name: spill;
        }
        @keyframes beam {
          from {
            clip-path: polygon(50% 0, 50% 0, 50% 100%, 50% 100%);
          }
        }
        @keyframes leaf {
          from {
            transform: rotateY(0deg);
          }
        }
        @keyframes spill {
          from {
            clip-path: polygon(
              var(--l) 0,
              var(--l) 0,
              calc(var(--l) - var(--door-w) * 1.5) 100%,
              calc(var(--l) - var(--door-w) * 1.5) 100%
            );
          }
        }
      }
    </style>
  </head>
  <body>
    <main class="scene">
      <div class="language">EN</div>
      <div class="wall">
        <div class="beam" aria-hidden="true"></div>
        <div class="lamp" aria-hidden="true"></div>
        <div class="copy">
          <h1>Anthony<br />Hoang</h1>
          <div class="text">
            <p class="status">This site opens soon.</p>
            <p class="headline">
              Full-stack engineer building
              <span style="white-space: nowrap">AI-powered</span> products
            </p>
            <p class="note">I am still preparing the work to show here.</p>
            <a class="action" href="#contact">Get in touch</a>
          </div>
        </div>
        <div class="door" aria-hidden="true"><div class="leaf"></div></div>
      </div>
      <div class="floor" aria-hidden="true"><div class="spill"></div></div>
    </main>
  </body>
</html>
```
