# PlotNote

**PlotNote** é um ambiente web estático voltado ao estudo de **Máximos e Mínimos de funções de duas variáveis $f(x, y)$** na disciplina de Cálculo II — abrangendo visualização 3D, curvas de nível, vetor gradiente, pontos críticos, Teste da Hessiana ($D = f_{xx}f_{yy} - f_{xy}^2$), Multiplicadores de Lagrange com uma restrição $g(x, y) = k$, calculadora simbólica, cadernos com LaTeX e whiteboard interativo.

---

## Recursos

- **Tela Inicial**:
  - Interface limpa em paleta pastel (modos claro e escuro), barra lateral translúcida com grupos recolhidos por padrão, tipografia editorial (`Instrument Serif` + `Inter`), busca rápida (`Ctrl+K`), pré-visualização 3D animada e cartões de exemplos clássicos.
- **Visualizador 3D + Curvas de Nível 2D**:
  - Superfície $z = f(x, y)$ interativa (rotação e zoom por mouse/trackpad) ao lado do mapa de curvas de nível, com barra de cores única compartilhada (escala **Pastel** padrão, além de Índigo-Teal, Viridis, Cividis e Divergente).
  - Controles rápidos para pontos críticos, projeção de curvas no 3D, campo de gradientes $\nabla f$, clique no 2D para inspeção de $\nabla f(x_0, y_0)$, exportação em PNG/SVG e salvamento em Cadernos.
- **Analisador de Pontos Críticos (Teste da Hessiana)**:
  - Passo a passo em LaTeX: derivadas $f_x$, $f_y$, sistema $\nabla f = \mathbf{0}$, derivadas de 2ª ordem ($f_{xx}, f_{yy}, f_{xy}$), discriminante $D(x, y)$ e classificação em máximo local, mínimo local, ponto de sela ou teste inconclusivo.
  - Utiliza **SymPy** como método principal para raízes exatas (frações e radicais) acompanhadas do valor decimal, recorrendo ao método numérico quando não há solução algébrica fechada, com avisos explícitos sobre resultados aproximados ou buscas potencialmente incompletas.
- **Multiplicadores de Lagrange**:
  - Resolução de $\nabla f = \lambda \nabla g$ com $g(x, y) = k$ via SymPy (e fallback numérico 3×3 quando necessário), visualização da restrição sobre as curvas de nível com os vetores $\nabla f$ e $\nabla g$ e projeção da curva da restrição sobre a superfície 3D.
- **Calculadora**:
  - Entrada matemática com teclado virtual, operações para $f_x$, $f_y$, 2ª ordem, $\nabla f$, Hessiana/$D$ e avaliação pontual em $(x_0, y_0)$, histórico persistido no navegador e salvamento em Cadernos.
- **Cadernos, Pastas, Notas e Whiteboard**:
  - Árvore de pastas e subpastas coloridas com cartões translúcidos, pré-visualização do conteúdo, alternância Cartões/Lista, arrastar e soltar, tags coloridas, itens fixados e painel de propriedades.
  - Editor de notas (Quill) com títulos, listas, tabelas, código, fórmulas LaTeX inline e em bloco, inserção de cálculos/gráficos salvos e exportação em Markdown e PDF.
  - Whiteboard livre (Konva.js) com desenho à mão, formas, texto, upload de imagens, blocos arrastáveis (fórmulas LaTeX, gráficos e notas), zoom/pan por mouse e trackpad e exportação em PNG.
- **Exportação, Backup, Busca e Offline**:
  - Persistência local em IndexedDB (Dexie.js), exportação e importação de backup completo em JSON (e ZIP via JSZip quando houver imagens), busca instantânea em `Ctrl+K` por título e conteúdo e suporte offline após o primeiro carregamento via Service Worker (`./sw.js`).

---

## Armazenamento Local

Todos os dados (pastas, notas, cálculos, gráficos, whiteboards, imagens e histórico) ficam armazenados localmente no navegador via IndexedDB. O backup das informações mantidas localmente é responsabilidade do usuário.

---

## Bibliotecas via CDN (versões fixas)

| Biblioteca | Versão | Finalidade |
| --- | --- | --- |
| **Plotly.js** | `2.35.2` | Superfície 3D interativa, curvas de nível 2D, vetores gradiente e exportação PNG/SVG |
| **KaTeX** | `0.16.11` | Renderização rápida de expressões matemáticas em LaTeX |
| **MathLive** | `0.101.0` | Campo de entrada matemática visual e teclado virtual |
| **Nerdamer** | `1.1.13` | Derivadas simbólicas imediatas e formatação LaTeX |
| **Pyodide + SymPy** | `0.26.4` | Motor Python/SymPy sob demanda para soluções algébricas exatas |
| **Dexie.js** | `4.0.8` | Camada estruturada sobre IndexedDB para persistência local |
| **Quill** | `2.0.3` | Editor de notas rico com suporte a formatação e embeds LaTeX |
| **Konva.js** | `9.3.6` | Canvas 2D interativo com camadas e transformação para o whiteboard |
| **JSZip** | `3.10.1` | Empacotamento e leitura de backups completos em ZIP no navegador |
| **Lucide Icons** | `0.468.0` | Conjunto de ícones vetoriais de linha consistentes e leves via CDN |

---

## Execução Local

Por utilizar módulos ES (`type="module"`), sirva a raiz do repositório com qualquer servidor HTTP estático:

```bash
python3 -m http.server 8080
```

Em seguida, acesse `http://localhost:8080`.

