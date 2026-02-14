/* Warlock Sudoku — WoW Warlock-themed Sudoku game */

class SudokuGame {

    constructor() {
        /* Board state */
        this.solution = [];
        this.puzzle = [];
        this.board = [];
        this.notes = [];       // 9x9 of Sets

        /* Selection */
        this.selectedRow = -1;
        this.selectedCol = -1;

        /* Config */
        this.difficulty = 'normal';
        this.cellsToRemove = { normal: 35, heroic: 45, mythic: 52, 'mythic-plus': 58 };

        /* Modes & resources */
        this.notesMode = false;
        this.hintsRemaining = 3;
        this.undoStack = [];

        /* Timer */
        this.timer = 0;
        this.timerInterval = null;
        this.timerStarted = false;
        this.gameOver = false;

        /* Stats */
        this.stats = this.loadStats();

        this.setupEventListeners();
        this.tryResumeSavedGame();
    }

    /* ================================================================
       Event Listeners
       ================================================================ */

    setupEventListeners() {
        /* Mode screen */
        document.getElementById('start-btn').addEventListener('click', () => this.startFromModeScreen());

        /* Grid — delegated */
        document.getElementById('sudoku-grid').addEventListener('click', e => {
            const cell = e.target.closest('.cell');
            if (cell) this.selectCell(+cell.dataset.row, +cell.dataset.col);
        });

        /* Numpad */
        document.getElementById('numpad').addEventListener('click', e => {
            const btn = e.target.closest('.num-btn');
            if (btn) this.placeNumber(+btn.dataset.num);
        });

        /* Actions */
        document.getElementById('undo-btn').addEventListener('click', () => this.undo());
        document.getElementById('notes-btn').addEventListener('click', () => this.toggleNotesMode());
        document.getElementById('hint-btn').addEventListener('click', () => this.useHint());
        document.getElementById('erase-btn').addEventListener('click', () => this.eraseCell());

        /* Header */
        document.getElementById('back-btn').addEventListener('click', () => this.backToModes());

        /* Modal */
        document.getElementById('play-again-btn').addEventListener('click', () => {
            this.hideModal();
            this.newGame();
        });
        document.getElementById('change-diff-btn').addEventListener('click', () => {
            this.hideModal();
            this.showModeScreen();
        });

        /* Keyboard support */
        document.addEventListener('keydown', e => this.handleKeyboard(e));
    }

    handleKeyboard(e) {
        if (document.getElementById('mode-screen').classList.contains('hidden') === false) return;
        if (this.gameOver) return;
        const num = +e.key;
        if (num >= 1 && num <= 9) { this.placeNumber(num); return; }
        if (e.key === 'Backspace' || e.key === 'Delete') { this.eraseCell(); return; }
        if (e.key === 'z' && (e.ctrlKey || e.metaKey)) { this.undo(); return; }
        if (e.key === 'n' || e.key === 'N') { this.toggleNotesMode(); return; }
        /* Arrow keys */
        if (e.key.startsWith('Arrow') && this.selectedRow >= 0) {
            e.preventDefault();
            let r = this.selectedRow, c = this.selectedCol;
            if (e.key === 'ArrowUp' && r > 0) r--;
            if (e.key === 'ArrowDown' && r < 8) r++;
            if (e.key === 'ArrowLeft' && c > 0) c--;
            if (e.key === 'ArrowRight' && c < 8) c++;
            this.selectCell(r, c);
        }
    }

    /* ================================================================
       Screen Management
       ================================================================ */

    startFromModeScreen() {
        const radio = document.querySelector('input[name="difficulty"]:checked');
        this.difficulty = radio ? radio.value : 'normal';
        localStorage.setItem('warlock-sudoku-difficulty', this.difficulty);
        document.getElementById('mode-screen').classList.add('hidden');
        document.getElementById('game-container').classList.remove('hidden');
        this.newGame();
    }

    showModeScreen() {
        this.stopTimer();
        document.getElementById('game-container').classList.add('hidden');
        document.getElementById('win-modal').classList.add('hidden');
        document.getElementById('mode-screen').classList.remove('hidden');

        /* Restore last difficulty */
        const saved = localStorage.getItem('warlock-sudoku-difficulty') || 'normal';
        const radio = document.querySelector(`input[name="difficulty"][value="${saved}"]`);
        if (radio) radio.checked = true;

        this.updateModeStats();
    }

    backToModes() {
        if (!this.gameOver && this.timerStarted) {
            if (!confirm('Abandon this ritual? Your progress will be lost.')) return;
        }
        this.clearSavedGame();
        this.showModeScreen();
    }

    updateModeStats() {
        document.getElementById('mode-games-won').textContent = `Games Won: ${this.stats.gamesWon}`;
        document.getElementById('mode-best-streak').textContent = `Best Streak: ${this.stats.bestStreak}`;
    }

    /* ================================================================
       Puzzle Generation
       ================================================================ */

    newGame() {
        this.gameOver = false;
        this.notesMode = false;
        this.hintsRemaining = 3;
        this.undoStack = [];
        this.selectedRow = -1;
        this.selectedCol = -1;
        this.timer = 0;
        this.timerStarted = false;
        this.stopTimer();

        document.getElementById('notes-btn').classList.remove('active');

        /* Show generating state */
        const grid = document.getElementById('sudoku-grid');
        grid.innerHTML = '<span class="generating-text">Summoning puzzle...</span>';

        /* Use requestAnimationFrame so the UI updates before heavy generation */
        requestAnimationFrame(() => {
            this.solution = this.generateSolution();
            const removed = this.cellsToRemove[this.difficulty] || 35;
            this.puzzle = this.generatePuzzle(this.solution, removed);
            this.board = this.deepCopy(this.puzzle);
            this.notes = Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => new Set()));

            this.renderGrid();
            this.renderHeader();
            this.updateNumpadCompletion();
            this.saveGame();
        });
    }

    generateSolution() {
        const grid = Array.from({ length: 9 }, () => Array(9).fill(0));
        this.solveFill(grid);
        return grid;
    }

    solveFill(grid) {
        for (let r = 0; r < 9; r++) {
            for (let c = 0; c < 9; c++) {
                if (grid[r][c] !== 0) continue;
                const nums = this.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
                for (const n of nums) {
                    if (this.isValid(grid, r, c, n)) {
                        grid[r][c] = n;
                        if (this.solveFill(grid)) return true;
                        grid[r][c] = 0;
                    }
                }
                return false;
            }
        }
        return true;
    }

    generatePuzzle(solution, toRemove) {
        const puzzle = this.deepCopy(solution);
        const positions = this.shuffle(
            Array.from({ length: 81 }, (_, i) => [Math.floor(i / 9), i % 9])
        );
        let removed = 0;
        for (const [r, c] of positions) {
            if (removed >= toRemove) break;
            const saved = puzzle[r][c];
            puzzle[r][c] = 0;
            if (this.countSolutions(puzzle, 2) === 1) {
                removed++;
            } else {
                puzzle[r][c] = saved;
            }
        }
        return puzzle;
    }

    countSolutions(grid, limit) {
        const g = this.deepCopy(grid);
        let count = 0;
        const solve = () => {
            if (count >= limit) return;
            for (let r = 0; r < 9; r++) {
                for (let c = 0; c < 9; c++) {
                    if (g[r][c] !== 0) continue;
                    for (let n = 1; n <= 9; n++) {
                        if (this.isValid(g, r, c, n)) {
                            g[r][c] = n;
                            solve();
                            if (count >= limit) return;
                            g[r][c] = 0;
                        }
                    }
                    return; // no valid number — backtrack
                }
            }
            count++;
        };
        solve();
        return count;
    }

    isValid(grid, row, col, num) {
        for (let i = 0; i < 9; i++) {
            if (grid[row][i] === num) return false;
            if (grid[i][col] === num) return false;
        }
        const br = Math.floor(row / 3) * 3;
        const bc = Math.floor(col / 3) * 3;
        for (let r = br; r < br + 3; r++) {
            for (let c = bc; c < bc + 3; c++) {
                if (grid[r][c] === num) return false;
            }
        }
        return true;
    }

    /* ================================================================
       Cell Interaction
       ================================================================ */

    selectCell(row, col) {
        this.selectedRow = row;
        this.selectedCol = col;
        this.updateHighlighting();
        this.vibrate(5);
    }

    placeNumber(num) {
        const r = this.selectedRow, c = this.selectedCol;
        if (r < 0 || this.gameOver) return;
        if (this.puzzle[r][c] !== 0) return; // given cell

        if (!this.timerStarted) this.startTimer();

        if (this.notesMode) {
            const prevNotes = new Set(this.notes[r][c]);
            if (this.board[r][c] !== 0) return; // cell already has a number
            if (this.notes[r][c].has(num)) {
                this.notes[r][c].delete(num);
            } else {
                this.notes[r][c].add(num);
            }
            this.undoStack.push({ type: 'note', row: r, col: c, prevNotes, prevValue: 0 });
            this.renderCell(r, c);
            this.saveGame();
            return;
        }

        const prevValue = this.board[r][c];
        const prevNotes = new Set(this.notes[r][c]);
        this.board[r][c] = num;
        this.notes[r][c].clear();
        this.undoStack.push({ type: 'place', row: r, col: c, prevValue, prevNotes });

        /* Auto-remove note from peers */
        this.removeNoteFromPeers(r, c, num);

        this.renderCell(r, c);
        this.updateHighlighting();
        this.updateNumpadCompletion();

        /* Animate */
        const cellEl = this.getCellEl(r, c);
        if (cellEl) {
            cellEl.classList.add('just-placed');
            setTimeout(() => cellEl.classList.remove('just-placed'), 400);
        }

        /* Conflict feedback */
        if (this.board[r][c] !== this.solution[r][c]) {
            if (cellEl) {
                cellEl.classList.add('conflict-shake');
                setTimeout(() => cellEl.classList.remove('conflict-shake'), 300);
            }
            this.vibrate([30, 50, 30]);
        } else {
            this.vibrate(10);
        }

        this.saveGame();
        if (this.checkWin()) this.endGame();
    }

    eraseCell() {
        const r = this.selectedRow, c = this.selectedCol;
        if (r < 0 || this.gameOver) return;
        if (this.puzzle[r][c] !== 0) return;

        const prevValue = this.board[r][c];
        const prevNotes = new Set(this.notes[r][c]);
        if (prevValue === 0 && prevNotes.size === 0) return;

        this.board[r][c] = 0;
        this.notes[r][c].clear();
        this.undoStack.push({ type: 'erase', row: r, col: c, prevValue, prevNotes });

        this.renderCell(r, c);
        this.updateHighlighting();
        this.updateNumpadCompletion();
        this.saveGame();
    }

    toggleNotesMode() {
        this.notesMode = !this.notesMode;
        document.getElementById('notes-btn').classList.toggle('active', this.notesMode);
        this.vibrate(10);
    }

    useHint() {
        const r = this.selectedRow, c = this.selectedCol;
        if (r < 0 || this.gameOver) return;
        if (this.hintsRemaining <= 0) return;
        if (this.puzzle[r][c] !== 0) return;
        if (this.board[r][c] === this.solution[r][c]) return;

        if (!this.timerStarted) this.startTimer();

        const prevValue = this.board[r][c];
        const prevNotes = new Set(this.notes[r][c]);
        this.board[r][c] = this.solution[r][c];
        this.notes[r][c].clear();
        this.hintsRemaining--;
        this.undoStack.push({ type: 'hint', row: r, col: c, prevValue, prevNotes });

        this.removeNoteFromPeers(r, c, this.board[r][c]);

        this.renderCell(r, c);
        this.renderHeader();
        this.updateHighlighting();
        this.updateNumpadCompletion();

        const cellEl = this.getCellEl(r, c);
        if (cellEl) {
            cellEl.classList.add('hint-revealed');
            setTimeout(() => cellEl.classList.remove('hint-revealed'), 800);
        }

        this.saveGame();
        if (this.checkWin()) this.endGame();
    }

    undo() {
        if (this.undoStack.length === 0 || this.gameOver) return;
        const entry = this.undoStack.pop();
        const { row: r, col: c, prevValue, prevNotes } = entry;

        this.board[r][c] = prevValue;
        this.notes[r][c] = new Set(prevNotes);
        if (entry.type === 'hint') this.hintsRemaining++;

        this.renderCell(r, c);
        this.renderHeader();
        this.updateHighlighting();
        this.updateNumpadCompletion();
        this.saveGame();
        this.vibrate(10);
    }

    /* ================================================================
       Helpers
       ================================================================ */

    removeNoteFromPeers(row, col, num) {
        const br = Math.floor(row / 3) * 3;
        const bc = Math.floor(col / 3) * 3;
        for (let i = 0; i < 9; i++) {
            this.notes[row][i].delete(num);
            this.notes[i][col].delete(num);
        }
        for (let r = br; r < br + 3; r++) {
            for (let c = bc; c < bc + 3; c++) {
                this.notes[r][c].delete(num);
            }
        }
    }

    hasConflict(row, col) {
        const num = this.board[row][col];
        if (num === 0) return false;
        /* Check row */
        for (let c = 0; c < 9; c++) {
            if (c !== col && this.board[row][c] === num) return true;
        }
        /* Check col */
        for (let r = 0; r < 9; r++) {
            if (r !== row && this.board[r][col] === num) return true;
        }
        /* Check box */
        const br = Math.floor(row / 3) * 3;
        const bc = Math.floor(col / 3) * 3;
        for (let r = br; r < br + 3; r++) {
            for (let c = bc; c < bc + 3; c++) {
                if (r !== row && c !== col && this.board[r][c] === num) return true;
            }
        }
        return false;
    }

    checkWin() {
        for (let r = 0; r < 9; r++) {
            for (let c = 0; c < 9; c++) {
                if (this.board[r][c] !== this.solution[r][c]) return false;
            }
        }
        return true;
    }

    /* ================================================================
       Rendering
       ================================================================ */

    renderGrid() {
        const grid = document.getElementById('sudoku-grid');
        grid.innerHTML = '';
        for (let r = 0; r < 9; r++) {
            for (let c = 0; c < 9; c++) {
                const cell = document.createElement('div');
                cell.className = 'cell';
                cell.dataset.row = r;
                cell.dataset.col = c;
                if (c % 3 === 0 && c !== 0) cell.classList.add('box-left');
                if (r % 3 === 0 && r !== 0) cell.classList.add('box-top');
                if (this.puzzle[r][c] !== 0) {
                    cell.classList.add('given');
                    cell.textContent = this.puzzle[r][c];
                } else if (this.board[r][c] !== 0) {
                    cell.textContent = this.board[r][c];
                } else if (this.notes[r][c].size > 0) {
                    cell.appendChild(this.buildNotesGrid(r, c));
                }
                grid.appendChild(cell);
            }
        }
    }

    renderCell(r, c) {
        const cell = this.getCellEl(r, c);
        if (!cell) return;

        /* Clear content */
        cell.textContent = '';
        while (cell.firstChild) cell.removeChild(cell.firstChild);

        /* Preserve structural classes */
        cell.className = 'cell';
        if (c % 3 === 0 && c !== 0) cell.classList.add('box-left');
        if (r % 3 === 0 && r !== 0) cell.classList.add('box-top');

        if (this.puzzle[r][c] !== 0) {
            cell.classList.add('given');
            cell.textContent = this.puzzle[r][c];
        } else if (this.board[r][c] !== 0) {
            cell.textContent = this.board[r][c];
            if (this.hasConflict(r, c)) cell.classList.add('conflict');
        } else if (this.notes[r][c].size > 0) {
            cell.appendChild(this.buildNotesGrid(r, c));
        }

        /* Re-apply highlighting */
        this.applyCellHighlight(cell, r, c);
    }

    buildNotesGrid(r, c) {
        const container = document.createElement('div');
        container.className = 'notes-grid';
        for (let n = 1; n <= 9; n++) {
            const d = document.createElement('span');
            d.className = 'note-digit';
            if (this.notes[r][c].has(n)) d.textContent = n;
            container.appendChild(d);
        }
        return container;
    }

    updateHighlighting() {
        const cells = document.querySelectorAll('.cell');
        cells.forEach(cell => {
            const r = +cell.dataset.row;
            const c = +cell.dataset.col;
            cell.classList.remove('selected', 'highlighted', 'same-number', 'conflict');
            this.applyCellHighlight(cell, r, c);
        });
    }

    applyCellHighlight(cell, r, c) {
        const sr = this.selectedRow, sc = this.selectedCol;
        if (sr < 0) return;

        if (r === sr && c === sc) {
            cell.classList.add('selected');
        } else {
            /* Same row, col, or box */
            const sameRow = r === sr;
            const sameCol = c === sc;
            const sameBox = Math.floor(r / 3) === Math.floor(sr / 3) &&
                            Math.floor(c / 3) === Math.floor(sc / 3);
            if (sameRow || sameCol || sameBox) cell.classList.add('highlighted');

            /* Same number */
            const selectedNum = this.board[sr][sc];
            if (selectedNum !== 0 && this.board[r][c] === selectedNum) {
                cell.classList.add('same-number');
            }
        }

        /* Conflicts */
        if (this.board[r][c] !== 0 && this.puzzle[r][c] === 0 && this.hasConflict(r, c)) {
            cell.classList.add('conflict');
        }
    }

    updateNumpadCompletion() {
        for (let n = 1; n <= 9; n++) {
            let count = 0;
            for (let r = 0; r < 9; r++) {
                for (let c = 0; c < 9; c++) {
                    if (this.board[r][c] === n && this.board[r][c] === this.solution[r][c]) count++;
                }
            }
            const btn = document.querySelector(`.num-btn[data-num="${n}"]`);
            if (btn) btn.classList.toggle('completed', count >= 9);
        }
    }

    renderHeader() {
        const labels = { normal: 'Normal', heroic: 'Heroic', mythic: 'Mythic', 'mythic-plus': 'Mythic+' };
        document.getElementById('difficulty-badge').textContent = labels[this.difficulty] || 'Normal';
        document.getElementById('timer').textContent = this.formatTime(this.timer);
        document.getElementById('hints-display').textContent = `Hints: ${this.hintsRemaining}`;
    }

    getCellEl(r, c) {
        return document.querySelector(`.cell[data-row="${r}"][data-col="${c}"]`);
    }

    /* ================================================================
       Timer
       ================================================================ */

    startTimer() {
        if (this.timerStarted) return;
        this.timerStarted = true;
        this.timerInterval = setInterval(() => {
            this.timer++;
            document.getElementById('timer').textContent = this.formatTime(this.timer);
        }, 1000);
    }

    stopTimer() {
        if (this.timerInterval) {
            clearInterval(this.timerInterval);
            this.timerInterval = null;
        }
    }

    formatTime(s) {
        const m = Math.floor(s / 60);
        const sec = s % 60;
        return `${m}:${sec.toString().padStart(2, '0')}`;
    }

    /* ================================================================
       Win / End Game
       ================================================================ */

    endGame() {
        this.gameOver = true;
        this.stopTimer();
        this.clearSavedGame();
        this.vibrate([50, 80, 50, 80, 100]);

        /* Update stats */
        this.stats.gamesWon++;
        this.stats.gamesPlayed++;
        this.updateStreak();

        const key = this.difficulty;
        if (!this.stats.bestTimes[key] || this.timer < this.stats.bestTimes[key]) {
            this.stats.bestTimes[key] = this.timer;
        }
        this.saveStats();

        /* Win celebration — pulse all cells */
        const cells = document.querySelectorAll('.cell');
        cells.forEach((cell, i) => {
            setTimeout(() => {
                cell.style.animation = 'winGlow 0.6s ease-out';
                setTimeout(() => cell.style.animation = '', 600);
            }, i * 12);
        });

        /* Show modal after cascade */
        setTimeout(() => this.showWinModal(), 1200);
    }

    showWinModal() {
        const flavor = this.getWinFlavor();
        const isNewBest = this.stats.bestTimes[this.difficulty] === this.timer;

        document.getElementById('win-flavor').textContent = flavor;
        document.getElementById('win-stats').innerHTML = [
            `<strong>Time:</strong> ${this.formatTime(this.timer)}${isNewBest ? ' (New best!)' : ''}`,
            `<strong>Difficulty:</strong> ${this.difficulty.replace('-', ' ')}`,
            `<strong>Games Won:</strong> ${this.stats.gamesWon}`,
            `<strong>Streak:</strong> ${this.stats.currentStreak}`,
        ].join('<br>');

        document.getElementById('win-modal').classList.remove('hidden');
    }

    hideModal() {
        document.getElementById('win-modal').classList.add('hidden');
    }

    getWinFlavor() {
        const d = this.difficulty;
        const fast = this.timer < 180;
        if (d === 'mythic-plus' && fast) return 'The Burning Legion bows before your intellect. You are the true Dark Titan of Sudoku.';
        if (d === 'mythic-plus') return 'Gul\'dan would be proud... if he still had a soul to feel with.';
        if (d === 'mythic' && fast) return 'The Shadow Council has a new champion.';
        if (d === 'mythic') return 'Darkness courses through your veins. The ritual is complete.';
        if (d === 'heroic') return 'Your dark pact grows stronger. The demons whisper your name in reverence.';
        if (fast) return 'Swift as a Shadow Bolt. The apprentice shows promise.';
        return 'The ritual is complete. Your soul remains... for now.';
    }

    /* ================================================================
       Stats & Persistence
       ================================================================ */

    loadStats() {
        try {
            const raw = localStorage.getItem('warlock-sudoku-stats');
            if (raw) {
                const s = JSON.parse(raw);
                return {
                    gamesWon: s.gamesWon || 0,
                    gamesPlayed: s.gamesPlayed || 0,
                    bestTimes: s.bestTimes || {},
                    currentStreak: s.currentStreak || 0,
                    bestStreak: s.bestStreak || 0,
                    lastPlayDate: s.lastPlayDate || null,
                };
            }
        } catch (e) { /* ignore */ }
        return { gamesWon: 0, gamesPlayed: 0, bestTimes: {}, currentStreak: 0, bestStreak: 0, lastPlayDate: null };
    }

    saveStats() {
        localStorage.setItem('warlock-sudoku-stats', JSON.stringify(this.stats));
    }

    updateStreak() {
        const today = new Date().toISOString().slice(0, 10);
        if (this.stats.lastPlayDate === today) return; // already counted today

        const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
        if (this.stats.lastPlayDate === yesterday) {
            this.stats.currentStreak++;
        } else {
            this.stats.currentStreak = 1;
        }
        if (this.stats.currentStreak > this.stats.bestStreak) {
            this.stats.bestStreak = this.stats.currentStreak;
        }
        this.stats.lastPlayDate = today;
    }

    saveGame() {
        const data = {
            solution: this.solution,
            puzzle: this.puzzle,
            board: this.board,
            notes: this.notes.map(row => row.map(s => [...s])),
            difficulty: this.difficulty,
            timer: this.timer,
            hintsRemaining: this.hintsRemaining,
            undoStack: this.undoStack.map(e => ({
                ...e,
                prevNotes: [...(e.prevNotes || [])],
            })),
        };
        localStorage.setItem('warlock-sudoku-save', JSON.stringify(data));
    }

    tryResumeSavedGame() {
        try {
            const raw = localStorage.getItem('warlock-sudoku-save');
            if (!raw) { this.showModeScreen(); return; }

            const data = JSON.parse(raw);
            this.solution = data.solution;
            this.puzzle = data.puzzle;
            this.board = data.board;
            this.notes = data.notes.map(row => row.map(arr => new Set(arr)));
            this.difficulty = data.difficulty;
            this.timer = data.timer || 0;
            this.hintsRemaining = data.hintsRemaining ?? 3;
            this.undoStack = (data.undoStack || []).map(e => ({
                ...e,
                prevNotes: new Set(e.prevNotes || []),
            }));
            this.gameOver = false;
            this.notesMode = false;

            document.getElementById('mode-screen').classList.add('hidden');
            document.getElementById('game-container').classList.remove('hidden');
            this.renderGrid();
            this.renderHeader();
            this.updateNumpadCompletion();

            /* Resume timer */
            this.timerStarted = true;
            this.timerInterval = setInterval(() => {
                this.timer++;
                document.getElementById('timer').textContent = this.formatTime(this.timer);
            }, 1000);
        } catch (e) {
            this.clearSavedGame();
            this.showModeScreen();
        }
    }

    clearSavedGame() {
        localStorage.removeItem('warlock-sudoku-save');
    }

    /* ================================================================
       Utilities
       ================================================================ */

    shuffle(arr) {
        const a = [...arr];
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    }

    deepCopy(grid) {
        return grid.map(row => [...row]);
    }

    vibrate(pattern) {
        if (navigator.vibrate) navigator.vibrate(pattern);
    }
}

/* ===== Boot ===== */
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
}

const game = new SudokuGame();
