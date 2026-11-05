/**
 * LORDDUNGEON - LÓGICA DE CADASTRO DO PLAYER
 * Consome os dados de raças/classes e calcula a herança matemática baseada em GDD.
 */

document.addEventListener('DOMContentLoaded', async () => {
    const form = document.getElementById('form-cadastro');
    const selectRaca = document.getElementById('raca');
    const selectClasse = document.getElementById('classe');

    // Estado local para reter os valores gerados pelos dados (1 a 10)
    const atributosBase = { forca: 0, inteligencia: 0, destreza: 0, sorte: 0 };

    // Inicialização
    await popularFiltrosPlayer();
    configurarBotoesDeDado();

    // Eventos de alteração para recalcular ficha em tempo real caso mude raça ou classe
    selectRaca.addEventListener('change', () => atualizarDisplayAtributos());
    selectClasse.addEventListener('change', () => atualizarDisplayAtributos());

    /**
     * Busca raças e classes locais no banco do navegador filtrando apenas o escopo de 'player'
     */
    async function popularFiltrosPlayer() {
        const racas = (await StorageService.obterTodos('RACAS')).filter(r => r.tipoUso === 'player');
        const classes = (await StorageService.obterTodos('CLASSES')).filter(c => c.tipoUso === 'player');

        selectRaca.innerHTML = '<option value="" disabled selected>Selecione a Raça...</option>';
        racas.forEach(r => selectRaca.innerHTML += `<option value="${r.id}">${r.nome}</option>`);

        selectClasse.innerHTML = '<option value="" disabled selected>Selecione a Classe...</option>';
        classes.forEach(c => selectClasse.innerHTML += `<option value="${c.id}">${c.nome}</option>`);
    }

    /**
     * Liga os eventos de clique de cada dado (🎲) para gerar valores aleatórios (1-10)
     */
    function configurarBotoesDeDado() {
        const chavesAtributos = ['forca', 'inteligencia', 'destreza', 'sorte'];

        chavesAtributos.forEach(attr => {
            document.getElementById(`roll-${attr}`).addEventListener('click', async () => {
                // Rolagem de Dado d10 clássico de RPG (1 a 10)
                const valorSorteado = Math.floor(Math.random() * 10) + 1;
                atributosBase[attr] = valorSorteado;

                await atualizarDisplayAtributos();
            });
        });
    }

    /**
     * Realiza a somatória da regra matemática descrita no GDD e exibe na interface
     */
    async function atualizarDisplayAtributos() {
        const racaSelecionada = await StorageService.obterPorId('RACAS', selectRaca.value);
        const classeSelecionada = await StorageService.obterPorId('CLASSES', selectClasse.value);

        const bonusArmaduraRaca = racaSelecionada?.bonus?.armadura || 0;
        const bonusArmaduraClasse = classeSelecionada?.bonus?.armadura || 0;
        const armaduraTotal = bonusArmaduraRaca + bonusArmaduraClasse;

        document.getElementById('val-armadura').textContent = `${armaduraTotal} (${bonusArmaduraRaca} + ${bonusArmaduraClasse})`;

        const chaves = ['forca', 'inteligencia', 'destreza', 'sorte'];

        chaves.forEach(attr => {
            const base = atributosBase[attr];
            const elementoText = document.getElementById(`val-${attr}`);

            if (base === 0) {
                elementoText.textContent = '--';
                return;
            }

            // Captura os bônus das tabelas relacionais do banco local se houver seleção
            const bonusRaca = racaSelecionada?.bonus?.[attr] || 0;
            const bonusClasse = classeSelecionada?.bonus?.[attr] || 0;

            const totalFinal = base + bonusRaca + bonusClasse;

            // Formatação visual amigável: Valor Base + (Soma dos bônus se houver)
            if (bonusRaca || bonusClasse) {
                elementoText.textContent = `${totalFinal} (${base} + ${bonusRaca + bonusClasse})`;
            } else {
                elementoText.textContent = `${totalFinal}`;
            }
        });
    }

    // Processamento Final do Cadastro do Herói
    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        // Validação: Garante que todos os dados foram rolados antes de prosseguir
        if (Object.values(atributosBase).some(v => v === 0)) {
            alert('Por favor, role todos os atributos no dado (🎲) antes de iniciar a jornada!');
            return;
        }

        const racaObj = await StorageService.obterPorId('RACAS', selectRaca.value);
        const classeObj = await StorageService.obterPorId('CLASSES', selectClasse.value);

        if (!racaObj || !classeObj) {
            alert('Escolha uma raça e uma classe válidas antes de continuar.');
            return;
        }

        // Montagem do Personagem Ativo de acordo com os Status Derivados do GDD
        const fichaHeroi = {
            id: 'char_' + Date.now(),
            nome: document.getElementById('nome').value.trim(),
            racaId: racaObj.id,
            classeId: classeObj.id,
            idade: parseInt(document.getElementById('idade').value),
            nivel: 1,
            gold: 100, // Gold Inicial padrão
            experiencia: 0,
            atributosBase: { ...atributosBase },
            atributosFicha: {
                forca: atributosBase.forca + (racaObj.bonus?.forca || 0) + (classeObj.bonus?.forca || 0),
                inteligencia: atributosBase.inteligencia + (racaObj.bonus?.inteligencia || 0) + (classeObj.bonus?.inteligencia || 0),
                destreza: atributosBase.destreza + (racaObj.bonus?.destreza || 0) + (classeObj.bonus?.destreza || 0),
                sorte: atributosBase.sorte + (racaObj.bonus?.sorte || 0) + (classeObj.bonus?.sorte || 0),
                armadura: (racaObj.bonus?.armadura || 0) + (classeObj.bonus?.armadura || 0)
            },
            equipamentos: { head: null, ring: null, weapon: null, chest: null, shield: null, gloves: null, legs: null, boots: null },
            bolsa: Array(30).fill(null) // Bolsa vazia com os 30 slots estáticos desenhados
        };

        // Salva o personagem gerado no slot de Player Ativo no StorageService
        try {
            await StorageService.salvar('PLAYER_CHARACTER', fichaHeroi);
        } catch (erro) {
            console.error(erro);
            alert(`Não foi possível salvar o herói no banco: ${erro.message}`);
            return;
        }

        alert(`Jornada Iniciada! Bem-vindo ao LordDungeon, ${fichaHeroi.nome}!`);

        // Redireciona para a tela de batalha para testar o combate
        window.location.href = 'batalha.html';
    });
});
