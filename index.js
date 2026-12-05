"use strict";
/**
 * Kanban Board Task Manager
 * Pure TypeScript implementation for CRUD operations and LocalStorage management
 */
/**
 * Storage Manager for persisting tasks and metadata in browser LocalStorage
 */
class TaskStorage {
    static STORAGE_KEY = 'kanban_tasks_v1';
    static COUNTER_KEY = 'kanban_counter_v1';
    static getTasks() {
        try {
            const data = localStorage.getItem(this.STORAGE_KEY);
            if (!data)
                return [];
            const parsed = JSON.parse(data);
            if (Array.isArray(parsed)) {
                return parsed;
            }
            return [];
        }
        catch (error) {
            console.error('Failed to load tasks from localStorage:', error);
            return [];
        }
    }
    static saveTasks(tasks) {
        try {
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify(tasks));
        }
        catch (error) {
            console.error('Failed to save tasks to localStorage:', error);
        }
    }
    static getNextCounter() {
        try {
            const counterStr = localStorage.getItem(this.COUNTER_KEY);
            let nextNumber = 1;
            if (counterStr !== null) {
                const parsed = parseInt(counterStr, 10);
                if (!isNaN(parsed) && parsed >= 0) {
                    nextNumber = parsed + 1;
                }
            }
            localStorage.setItem(this.COUNTER_KEY, nextNumber.toString());
            return nextNumber;
        }
        catch {
            return Date.now() % 1000;
        }
    }
}
/**
 * Main Kanban Application Controller
 */
class KanbanApp {
    tasks = [];
    taskToDeleteId = null;
    // DOM Elements - Modal & Form
    modal = document.getElementById('taskModal');
    modalTitle = document.getElementById('modalTitle');
    closeModalBtn = document.getElementById('closeModalBtn');
    cancelModalBtn = document.getElementById('cancelModalBtn');
    taskForm = document.getElementById('taskForm');
    taskIdInput = document.getElementById('taskIdInput');
    taskStatusInput = document.getElementById('taskStatusInput');
    taskTitleInput = document.getElementById('taskTitleInput');
    taskPrioritySelect = document.getElementById('taskPrioritySelect');
    taskDueDateInput = document.getElementById('taskDueDateInput');
    taskDescInput = document.getElementById('taskDescInput');
    charCounter = document.getElementById('charCounter');
    titleError = document.getElementById('titleError');
    submitBtnText = document.getElementById('submitBtnText');
    submitBtnIcon = document.getElementById('submitBtnIcon');
    openCreateModalBtn = document.getElementById('openCreateModalBtn');
    // DOM Elements - Delete Confirmation Modal
    deleteModal = document.getElementById('deleteModal');
    cancelDeleteBtn = document.getElementById('cancelDeleteBtn');
    confirmDeleteBtn = document.getElementById('confirmDeleteBtn');
    // DOM Elements - Column containers
    columns;
    constructor() {
        this.columns = {
            'todo': {
                section: document.getElementById('col-todo'),
                list: document.getElementById('list-todo'),
                count: document.getElementById('count-todo'),
                empty: document.getElementById('empty-todo'),
            },
            'in-progress': {
                section: document.getElementById('col-in-progress'),
                list: document.getElementById('list-in-progress'),
                count: document.getElementById('count-in-progress'),
                empty: document.getElementById('empty-in-progress'),
            },
            'completed': {
                section: document.getElementById('col-completed'),
                list: document.getElementById('list-completed'),
                count: document.getElementById('count-completed'),
                empty: document.getElementById('empty-completed'),
            },
        };
        this.init();
    }
    init() {
        // 1. Load tasks from local storage
        this.tasks = TaskStorage.getTasks();
        // 2. Attach all event listeners
        this.setupEventListeners();
        // 3. Render initial board state
        this.render();
    }
    // -------------------------------------------------------------
    // EVENT LISTENERS SETUP
    // -------------------------------------------------------------
    setupEventListeners() {
        // Open modal to create a task
        this.openCreateModalBtn.addEventListener('click', () => {
            this.openCreateModal('todo');
        });
        // Close modal triggers
        this.closeModalBtn.addEventListener('click', () => this.closeTaskModal());
        this.cancelModalBtn.addEventListener('click', () => this.closeTaskModal());
        this.modal.addEventListener('click', (e) => {
            if (e.target === this.modal) {
                this.closeTaskModal();
            }
        });
        // Character counter for textarea
        this.taskDescInput.addEventListener('input', () => {
            this.updateCharCounter();
        });
        // Remove error outline on title input
        this.taskTitleInput.addEventListener('input', () => {
            if (this.taskTitleInput.value.trim().length > 0) {
                this.titleError.classList.add('hidden');
                this.taskTitleInput.classList.remove('border-red-500');
                this.taskTitleInput.classList.add('border-purple-400');
            }
        });
        // Form submit for create/edit
        this.taskForm.addEventListener('submit', (e) => {
            e.preventDefault();
            this.handleFormSubmit();
        });
        // Delete Modal Actions
        this.cancelDeleteBtn.addEventListener('click', () => this.closeDeleteModal());
        this.deleteModal.addEventListener('click', (e) => {
            if (e.target === this.deleteModal) {
                this.closeDeleteModal();
            }
        });
        this.confirmDeleteBtn.addEventListener('click', () => {
            if (this.taskToDeleteId) {
                this.deleteTask(this.taskToDeleteId);
                this.closeDeleteModal();
            }
        });
        // Global keyboard shortcuts (Escape to close modals)
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (!this.modal.classList.contains('hidden')) {
                    this.closeTaskModal();
                }
                if (!this.deleteModal.classList.contains('hidden')) {
                    this.closeDeleteModal();
                }
            }
        });
        // Setup Drag and Drop on Columns
        this.setupDragAndDrop();
        // Setup delegation for clicks on tasks (buttons for actions, edits, deletes)
        document.addEventListener('click', (e) => {
            const target = e.target;
            // Click on "Click + to add one"
            const addPromptBtn = target.closest('.add-prompt-btn');
            if (addPromptBtn && addPromptBtn.dataset['addTo']) {
                const targetStatus = addPromptBtn.dataset['addTo'];
                this.openCreateModal(targetStatus);
                return;
            }
            // Card action button (e.g. Move to next status)
            const actionBtn = target.closest('[data-action="move"]');
            if (actionBtn) {
                const taskId = actionBtn.dataset['id'];
                const targetStatus = actionBtn.dataset['to'];
                if (taskId && targetStatus) {
                    this.moveTask(taskId, targetStatus);
                }
                return;
            }
            // Edit task button
            const editBtn = target.closest('[data-action="edit"]');
            if (editBtn) {
                const taskId = editBtn.dataset['id'];
                if (taskId) {
                    this.openEditModal(taskId);
                }
                return;
            }
            // Delete task button
            const deleteBtn = target.closest('[data-action="delete"]');
            if (deleteBtn) {
                const taskId = deleteBtn.dataset['id'];
                if (taskId) {
                    this.promptDelete(taskId);
                }
                return;
            }
        });
    }
    // -------------------------------------------------------------
    // DRAG AND DROP HANDLERS
    // -------------------------------------------------------------
    setupDragAndDrop() {
        const statusKeys = ['todo', 'in-progress', 'completed'];
        statusKeys.forEach((status) => {
            const colSection = this.columns[status].section;
            colSection.addEventListener('dragover', (e) => {
                e.preventDefault();
                if (e.dataTransfer) {
                    e.dataTransfer.dropEffect = 'move';
                }
                colSection.classList.add('drag-over');
            });
            colSection.addEventListener('dragleave', (e) => {
                // Only remove class if we are leaving the section itself
                if (!colSection.contains(e.relatedTarget)) {
                    colSection.classList.remove('drag-over');
                }
            });
            colSection.addEventListener('drop', (e) => {
                e.preventDefault();
                colSection.classList.remove('drag-over');
                const taskId = e.dataTransfer?.getData('text/plain');
                if (taskId) {
                    this.moveTask(taskId, status);
                }
            });
        });
    }
    // -------------------------------------------------------------
    // CRUD OPERATIONS
    // -------------------------------------------------------------
    /**
     * CREATE: Adds a new task
     */
    addTask(formData) {
        const nextNum = TaskStorage.getNextCounter();
        const newTask = {
            id: 'task_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 7),
            taskNumber: nextNum,
            title: formData.title.trim(),
            description: formData.description.trim(),
            priority: formData.priority,
            dueDate: formData.dueDate,
            createdAt: Date.now(),
            status: formData.status,
        };
        this.tasks.push(newTask);
        this.persistAndRender();
    }
    /**
     * UPDATE: Updates task details
     */
    updateTask(id, updatedFields) {
        const index = this.tasks.findIndex((t) => t.id === id);
        if (index !== -1) {
            const current = this.tasks[index];
            if (current) {
                this.tasks[index] = {
                    ...current,
                    ...updatedFields,
                };
                this.persistAndRender();
            }
        }
    }
    /**
     * UPDATE: Moves task to a different status column
     */
    moveTask(id, newStatus) {
        const task = this.tasks.find((t) => t.id === id);
        if (task && task.status !== newStatus) {
            task.status = newStatus;
            this.persistAndRender();
        }
    }
    /**
     * DELETE: Deletes task by ID
     */
    deleteTask(id) {
        this.tasks = this.tasks.filter((t) => t.id !== id);
        this.persistAndRender();
    }
    persistAndRender() {
        TaskStorage.saveTasks(this.tasks);
        this.render();
    }
    // -------------------------------------------------------------
    // MODAL LOGIC
    // -------------------------------------------------------------
    openCreateModal(defaultStatus = 'todo') {
        this.modalTitle.textContent = 'Create New Task';
        this.submitBtnText.textContent = 'Add Task';
        this.submitBtnIcon.innerHTML = '<i class="fa-solid fa-plus text-xs"></i>';
        // Reset form fields
        this.taskForm.reset();
        this.taskIdInput.value = '';
        this.taskStatusInput.value = defaultStatus;
        this.taskPrioritySelect.value = 'medium';
        this.taskTitleInput.value = '';
        this.taskDueDateInput.value = '';
        this.taskDescInput.value = '';
        this.updateCharCounter();
        // Reset error states
        this.titleError.classList.add('hidden');
        this.taskTitleInput.classList.remove('border-red-500');
        this.taskTitleInput.classList.add('border-purple-400');
        // Show modal & focus input
        this.modal.classList.remove('hidden');
        setTimeout(() => {
            this.taskTitleInput.focus();
        }, 50);
    }
    openEditModal(taskId) {
        const task = this.tasks.find((t) => t.id === taskId);
        if (!task)
            return;
        this.modalTitle.textContent = 'Edit Task';
        this.submitBtnText.textContent = 'Save Changes';
        this.submitBtnIcon.innerHTML = '<i class="fa-solid fa-check text-xs"></i>';
        this.taskIdInput.value = task.id;
        this.taskStatusInput.value = task.status;
        this.taskTitleInput.value = task.title;
        this.taskPrioritySelect.value = task.priority;
        this.taskDueDateInput.value = task.dueDate;
        this.taskDescInput.value = task.description;
        this.updateCharCounter();
        // Reset error states
        this.titleError.classList.add('hidden');
        this.taskTitleInput.classList.remove('border-red-500');
        this.taskTitleInput.classList.add('border-purple-400');
        this.modal.classList.remove('hidden');
        setTimeout(() => {
            this.taskTitleInput.focus();
        }, 50);
    }
    closeTaskModal() {
        this.modal.classList.add('hidden');
        this.taskForm.reset();
        this.taskIdInput.value = '';
        this.titleError.classList.add('hidden');
        this.taskTitleInput.classList.remove('border-red-500');
        this.taskTitleInput.classList.add('border-purple-400');
    }
    promptDelete(taskId) {
        this.taskToDeleteId = taskId;
        this.deleteModal.classList.remove('hidden');
    }
    closeDeleteModal() {
        this.taskToDeleteId = null;
        this.deleteModal.classList.add('hidden');
    }
    updateCharCounter() {
        const len = this.taskDescInput.value.length;
        this.charCounter.textContent = `${len}/500`;
    }
    handleFormSubmit() {
        const titleVal = this.taskTitleInput.value.trim();
        if (!titleVal) {
            this.titleError.classList.remove('hidden');
            this.taskTitleInput.classList.add('border-red-500');
            this.taskTitleInput.classList.remove('border-purple-400');
            this.taskTitleInput.focus();
            return;
        }
        const priorityVal = this.taskPrioritySelect.value;
        const dueDateVal = this.taskDueDateInput.value;
        const descVal = this.taskDescInput.value;
        const statusVal = this.taskStatusInput.value || 'todo';
        const existingId = this.taskIdInput.value;
        if (existingId) {
            // Edit existing task
            this.updateTask(existingId, {
                title: titleVal,
                priority: priorityVal,
                dueDate: dueDateVal,
                description: descVal,
            });
        }
        else {
            // Add new task
            this.addTask({
                title: titleVal,
                description: descVal,
                priority: priorityVal,
                dueDate: dueDateVal,
                status: statusVal,
            });
        }
        this.closeTaskModal();
    }
    // -------------------------------------------------------------
    // RENDERING
    // -------------------------------------------------------------
    render() {
        const statusKeys = ['todo', 'in-progress', 'completed'];
        statusKeys.forEach((status) => {
            const colData = this.columns[status];
            const tasksInCol = this.tasks.filter((t) => t.status === status);
            // Update count: e.g. "0 tasks", "1 task", "2 tasks"
            const countText = tasksInCol.length === 1 ? '1 task' : `${tasksInCol.length} tasks`;
            colData.count.textContent = countText;
            // Handle empty state vs task list
            if (tasksInCol.length === 0) {
                colData.list.innerHTML = '';
                colData.empty.classList.remove('hidden');
            }
            else {
                colData.empty.classList.add('hidden');
                colData.list.innerHTML = tasksInCol.map((task) => this.createTaskCardHtml(task)).join('');
                // Attach dragstart & dragend listeners to individual cards
                const cardElements = colData.list.querySelectorAll('.task-card');
                cardElements.forEach((card) => {
                    card.addEventListener('dragstart', (e) => {
                        if (e.dataTransfer) {
                            const taskId = card.dataset['taskId'] || '';
                            e.dataTransfer.setData('text/plain', taskId);
                            e.dataTransfer.effectAllowed = 'move';
                        }
                        card.classList.add('opacity-40', 'scale-[0.98]');
                    });
                    card.addEventListener('dragend', () => {
                        card.classList.remove('opacity-40', 'scale-[0.98]');
                    });
                });
            }
        });
    }
    /**
     * Generates the HTML for a single task card matching the provided design
     */
    createTaskCardHtml(task) {
        const formattedId = '#' + task.taskNumber.toString().padStart(3, '0');
        const escapedTitle = this.escapeHtml(task.title);
        const escapedDesc = this.escapeHtml(task.description);
        const formattedDue = task.dueDate ? this.formatDueDate(task.dueDate) : null;
        const timeAgo = this.formatTimeAgo(task.createdAt);
        // Priority styling configuration
        let dotColor = 'bg-amber-500';
        let textColor = 'text-amber-500';
        const upperPriority = task.priority.toUpperCase();
        if (task.priority === 'high') {
            dotColor = 'bg-red-500';
            textColor = 'text-red-500';
        }
        else if (task.priority === 'low') {
            dotColor = 'bg-blue-500';
            textColor = 'text-blue-500';
        }
        // Dynamic Action Buttons according to Column Status
        let actionButtonsHtml = '';
        if (task.status === 'todo') {
            actionButtonsHtml = `
        <div class="flex items-center gap-2 pt-2 border-t border-gray-100">
          <button
            type="button"
            data-action="move"
            data-id="${task.id}"
            data-to="in-progress"
            class="bg-amber-50 hover:bg-amber-100 active:scale-95 text-amber-600 border border-amber-200/60 font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <i class="fa-solid fa-play text-[9px]"></i>
            <span>Start</span>
          </button>
          <button
            type="button"
            data-action="move"
            data-id="${task.id}"
            data-to="completed"
            class="bg-emerald-50 hover:bg-emerald-100 active:scale-95 text-emerald-600 border border-emerald-200/60 font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <i class="fa-solid fa-check text-[10px]"></i>
            <span>Complete</span>
          </button>
        </div>
      `;
        }
        else if (task.status === 'in-progress') {
            actionButtonsHtml = `
        <div class="flex items-center gap-2 pt-2 border-t border-gray-100">
          <button
            type="button"
            data-action="move"
            data-id="${task.id}"
            data-to="todo"
            class="bg-blue-50 hover:bg-blue-100 active:scale-95 text-blue-600 border border-blue-200/60 font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <i class="fa-solid fa-arrow-left text-[10px]"></i>
            <span>To Do</span>
          </button>
          <button
            type="button"
            data-action="move"
            data-id="${task.id}"
            data-to="completed"
            class="bg-emerald-50 hover:bg-emerald-100 active:scale-95 text-emerald-600 border border-emerald-200/60 font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <i class="fa-solid fa-check text-[10px]"></i>
            <span>Complete</span>
          </button>
        </div>
      `;
        }
        else if (task.status === 'completed') {
            actionButtonsHtml = `
        <div class="flex items-center justify-between pt-2 border-t border-gray-100">
          <button
            type="button"
            data-action="move"
            data-id="${task.id}"
            data-to="in-progress"
            class="bg-purple-50 hover:bg-purple-100 active:scale-95 text-purple-600 border border-purple-200/60 font-medium text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <i class="fa-solid fa-rotate-left text-[10px]"></i>
            <span>Reopen</span>
          </button>
          <span class="text-xs font-semibold text-emerald-600 flex items-center gap-1">
            <i class="fa-solid fa-circle-check text-xs"></i> Completed
          </span>
        </div>
      `;
        }
        return `
      <div
        class="task-card bg-white rounded-xl border border-gray-100 p-4 shadow-sm hover:shadow-md transition-all duration-200 flex flex-col gap-2.5 cursor-grab active:cursor-grabbing group"
        draggable="true"
        data-task-id="${task.id}"
      >
        <!-- Top Row: ID & Quick Actions (Edit / Delete) -->
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-1.5 text-xs text-gray-400 font-medium">
            <span class="w-1.5 h-1.5 rounded-full bg-gray-300"></span>
            <span class="font-mono text-gray-400">${formattedId}</span>
          </div>
          <!-- Edit & Delete Buttons -->
          <div class="flex items-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
            <button
              type="button"
              data-action="edit"
              data-id="${task.id}"
              title="Edit Task"
              class="w-6 h-6 rounded-md hover:bg-purple-50 text-gray-400 hover:text-purple-600 flex items-center justify-center transition-colors cursor-pointer"
            >
              <i class="fa-regular fa-pen-to-square text-xs"></i>
            </button>
            <button
              type="button"
              data-action="delete"
              data-id="${task.id}"
              title="Delete Task"
              class="w-6 h-6 rounded-md hover:bg-red-50 text-gray-400 hover:text-red-600 flex items-center justify-center transition-colors cursor-pointer"
            >
              <i class="fa-regular fa-trash-can text-xs"></i>
            </button>
          </div>
        </div>

        <!-- Task Title -->
        <h3 class="font-bold text-gray-900 text-sm sm:text-base leading-snug break-words">
          ${escapedTitle}
        </h3>

        <!-- Task Description (if any) -->
        ${escapedDesc ? `
          <p class="text-xs sm:text-sm text-gray-500 break-words whitespace-pre-line line-clamp-3">
            ${escapedDesc}
          </p>
        ` : ''}

        <!-- Priority Badge -->
        <div class="flex items-center gap-1.5 mt-0.5">
          <span class="w-2 h-2 rounded-full ${dotColor}"></span>
          <span class="text-[11px] font-bold tracking-wider uppercase ${textColor}">
            ${upperPriority}
          </span>
        </div>

        <!-- Metadata: Due Date & Time Ago -->
        <div class="flex items-center gap-3 text-xs text-gray-400 font-medium mt-1">
          ${formattedDue ? `
            <div class="flex items-center gap-1">
              <i class="fa-regular fa-calendar text-[11px]"></i>
              <span>${formattedDue}</span>
            </div>
          ` : ''}
          <div class="flex items-center gap-1">
            <i class="fa-regular fa-clock text-[11px]"></i>
            <span>${timeAgo}</span>
          </div>
        </div>

        <!-- Action Buttons -->
        ${actionButtonsHtml}
      </div>
    `;
    }
    // -------------------------------------------------------------
    // HELPER FORMATTING METHODS
    // -------------------------------------------------------------
    formatDueDate(dateString) {
        if (!dateString)
            return '';
        try {
            const parts = dateString.split('-');
            if (parts.length === 3) {
                const year = parseInt(parts[0] || '0', 10);
                const month = parseInt(parts[1] || '0', 10) - 1;
                const day = parseInt(parts[2] || '0', 10);
                const date = new Date(year, month, day);
                return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            }
            return dateString;
        }
        catch {
            return dateString;
        }
    }
    formatTimeAgo(timestamp) {
        const elapsedSeconds = Math.floor((Date.now() - timestamp) / 1000);
        if (elapsedSeconds < 60)
            return 'Just now';
        const minutes = Math.floor(elapsedSeconds / 60);
        if (minutes < 60)
            return `${minutes}m ago`;
        const hours = Math.floor(minutes / 60);
        if (hours < 24)
            return `${hours}h ago`;
        const days = Math.floor(hours / 24);
        if (days < 30)
            return `${days}d ago`;
        return new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
    escapeHtml(str) {
        return str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }
}
// Initialize the Kanban application once the DOM is loaded
window.addEventListener('DOMContentLoaded', () => {
    new KanbanApp();
});
