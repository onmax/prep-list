<script setup lang="ts">
import { jsPDF } from 'jspdf'
import type { PrepDrawer, PrepList } from '~/utils/drawers'
import { DRAWERS, DRAWERS_VERSION, AVAILABLE_ICONS } from '~/utils/drawers'
import type { Recipe, RecipeCategory, RecipesBook } from '~/utils/recipes'
import { DEFAULT_CATEGORIES, RECIPES_VERSION } from '~/utils/recipes'

const authenticated = ref(false)
const api = $fetch.create({
  onResponseError: ({ response }) => {
    if (response.status === 401) authenticated.value = false
  }
})
const pin = ref<string[]>([])
const pinError = ref('')
const loading = ref(false)
const saving = ref(false)
const drawers = ref<PrepDrawer[]>([])

// Navigation state
type AppView = 'menu' | 'prep-list' | 'order-list' | 'recipes'
const currentView = ref<AppView>('menu')

// Recipes state
const recipeCategories = ref<RecipeCategory[]>([])
const recipesEditMode = ref(false)
const savingRecipes = ref(false)
const showRecipeModal = ref(false)
const showRecipeCategoryModal = ref(false)
const editingCategoryIndex = ref<number | null>(null)
const editingRecipeIndex = ref<number | null>(null)
const editingCategory = ref({ name: '', icon: 'i-heroicons-beaker' })
const editingRecipe = ref<{ name: string, ingredients: string[], instructions: string }>({ name: '', ingredients: [''], instructions: '' })
const editingSteps = ref<string[]>([''])
const expandedRecipeId = ref<string | null>(null)

// Recipe Creation state
const showCreateRecipeModal = ref(false)
const createRecipeName = ref('')
const createRecipeCategoryId = ref<string | null>(null)
const createIngredients = ref<string[]>([''])
const createSteps = ref<string[]>([''])
const createError = ref('')

// Recipe Import state
const importLoading = ref(false)
const importUrl = ref('')

// Reorder recipes within a category
const moveRecipeUp = (categoryIndex: number, recipeIndex: number) => {
  if (recipeIndex > 0) {
    const recipes = recipeCategories.value[categoryIndex].recipes
    const temp = recipes[recipeIndex]
    recipes[recipeIndex] = recipes[recipeIndex - 1]
    recipes[recipeIndex - 1] = temp
    autoSaveRecipes()
  }
}

const moveRecipeDown = (categoryIndex: number, recipeIndex: number) => {
  const recipes = recipeCategories.value[categoryIndex].recipes
  if (recipeIndex < recipes.length - 1) {
    const temp = recipes[recipeIndex]
    recipes[recipeIndex] = recipes[recipeIndex + 1]
    recipes[recipeIndex + 1] = temp
    autoSaveRecipes()
  }
}

// Category colors for drawers - clean, distinct colors
const DRAWER_COLORS = [
  'cat-green',
  'cat-teal',
  'cat-blue',
  'cat-violet',
  'cat-pink',
  'cat-amber',
  'cat-red',
  'cat-cyan',
]

const getDrawerColor = (index: number) => DRAWER_COLORS[index % DRAWER_COLORS.length]

// Track expanded drawers
const expandedDrawers = ref<Set<string>>(new Set())

const toggleDrawerExpanded = (drawerName: string) => {
  if (expandedDrawers.value.has(drawerName)) {
    expandedDrawers.value.delete(drawerName)
  } else {
    expandedDrawers.value.add(drawerName)
  }
}

const isDrawerExpanded = (drawerName: string) => expandedDrawers.value.has(drawerName)

const expandAllDrawers = () => {
  drawers.value.forEach(d => expandedDrawers.value.add(d.name))
}

const collapseAllDrawers = () => {
  expandedDrawers.value.clear()
}

// Edit mode state
const editMode = ref(false)

const exitEditMode = async () => {
  editMode.value = false
  await saveList()
}
const showItemModal = ref(false)
const showDrawerModal = ref(false)
const editingDrawerIndex = ref<number | null>(null)
const editingItemIndex = ref<number | null>(null)
const editingValue = ref({ name: '', icon: 'i-heroicons-cube' })

const setDefaultDrawers = () => {
  drawers.value = DRAWERS.map(d => ({
    name: d.name,
    icon: d.icon,
    items: d.items.map(name => ({ name, checked: false }))
  }))
}

const loadAll = () => Promise.all([fetchList(), fetchPreviousItems(), fetchOrderList(), fetchOrderHistory()])

const checkAuth = async () => {
  const session = await $fetch('/api/auth/check')
  authenticated.value = session.authenticated
  if (session.authenticated) await loadAll()
}

const onPinComplete = async (value: string[]) => {
  loading.value = true
  pinError.value = ''
  try {
    const { success } = await $fetch('/api/auth/verify', { method: 'POST', body: { pin: value.join('') } })
    if (success) {
      authenticated.value = true
      await loadAll()
    } else {
      pinError.value = 'Wrong PIN'
    }
  } catch (error) {
    pinError.value = (error as { statusMessage?: string }).statusMessage || 'Could not check the PIN'
  }
  pin.value = []
  loading.value = false
}

const fetchList = async () => {
  try {
    const data = await api('/api/list', { cache: 'no-store', query: { t: Date.now() } }) as PrepList | null
    console.log('Fetched from KV:', data)
    if (data?.drawers && data?.version === DRAWERS_VERSION) {
      drawers.value = data.drawers
      return
    }
    console.log('No data or version mismatch, using defaults')
  } catch (error) {
    console.error('Failed to fetch list, using defaults', error)
  }
  setDefaultDrawers()
}

const saveList = async () => {
  saving.value = true
  console.log('Saving to KV:', drawers.value)
  try {
    await api('/api/list', { method: 'POST', body: { drawers: drawers.value, version: DRAWERS_VERSION }, cache: 'no-store' })
    console.log('Saved successfully')
  } catch (error) {
    console.error('Failed to save list', error)
  } finally {
    saving.value = false
  }
}

const autoSaveList = () => {
  saveList()
}

const toggleItem = (drawerName: string, itemName: string) => {
  const drawer = drawers.value.find(d => d.name === drawerName)
  if (!drawer) return
  const item = drawer.items.find(i => i.name === itemName)
  if (item) {
    item.checked = !item.checked
    autoSaveList()
  }
}

const toggleItemLink = (drawerIndex: number, itemIndex: number) => {
  const item = drawers.value[drawerIndex].items[itemIndex]
  if (item) {
    item.linkedToOrder = !item.linkedToOrder
    autoSaveList()
  }
}

const clearAll = () => {
  drawers.value.forEach(drawer => {
    drawer.items.forEach(item => {
      item.checked = false
    })
  })
  autoSaveList()
}

// Custom item input
const customItemText = ref('')
const CUSTOM_ITEM_MAX_LENGTH = 50
const showSuggestions = ref(false)

// Previous items (history)
const previousItems = ref<string[]>([])
const showPreviousItemsModal = ref(false)

// Get all items from all drawers for search
const allDrawerItems = computed(() => {
  const items: { name: string, drawer: string }[] = []
  drawers.value.forEach(drawer => {
    drawer.items.forEach(item => {
      items.push({ name: item.name, drawer: drawer.name })
    })
  })
  return items
})

// Autocomplete suggestions
const filteredSuggestions = computed(() => {
  const query = customItemText.value.trim().toLowerCase()
  if (!query) return []

  const drawerMatches = allDrawerItems.value
    .filter(item => item.name.toLowerCase().includes(query))
    .map(item => ({ name: item.name, source: item.drawer }))

  const drawerNames = new Set(drawerMatches.map(m => m.name.toLowerCase()))
  const previousMatches = previousItems.value
    .filter(item => item.toLowerCase().includes(query) && !drawerNames.has(item.toLowerCase()))
    .map(item => ({ name: item, source: 'History' }))

  return [...drawerMatches, ...previousMatches].slice(0, 8)
})

const exactMatch = computed(() => {
  const query = customItemText.value.trim().toLowerCase()
  if (!query) return null

  const drawerMatch = allDrawerItems.value.find(item =>
    item.name.toLowerCase() === query
  )
  if (drawerMatch) return drawerMatch.name

  return previousItems.value.find(item =>
    item.toLowerCase() === query
  ) || null
})

const fetchPreviousItems = async () => {
  try {
    const items = await api<string[]>('/api/previous-items', { cache: 'no-store' })
    previousItems.value = items || []
  } catch (error) {
    console.error('Failed to fetch previous items', error)
  }
}

const saveToPreviousItems = async (item: string) => {
  try {
    await api('/api/previous-items', { method: 'POST', body: { item } })
    await fetchPreviousItems()
  } catch (error) {
    console.error('Failed to save to previous items', error)
  }
}

const addCustomItem = async (itemText?: string) => {
  const textToAdd = itemText || (exactMatch.value ? exactMatch.value : customItemText.value.trim())
  if (!textToAdd) return

  let otherDrawer = drawers.value.find(d => d.name === 'Other')
  if (!otherDrawer) {
    otherDrawer = { name: 'Other', icon: 'i-heroicons-pencil', items: [] }
    drawers.value.push(otherDrawer)
  }

  otherDrawer.items.push({ name: textToAdd, checked: true })
  customItemText.value = ''
  showSuggestions.value = false

  await saveToPreviousItems(textToAdd)
  autoSaveList()
}

const selectSuggestion = (suggestion: { name: string, source: string }) => {
  const existingDrawer = drawers.value.find(d => d.name === suggestion.source)
  if (existingDrawer) {
    const existingItem = existingDrawer.items.find(i => i.name === suggestion.name)
    if (existingItem) {
      existingItem.checked = true
      customItemText.value = ''
      showSuggestions.value = false
      autoSaveList()
      return
    }
  }
  addCustomItem(suggestion.name)
}

const hideSuggestionsDelayed = () => {
  setTimeout(() => {
    showSuggestions.value = false
  }, 150)
}

// ============ ORDER LIST ============
const orderItems = ref<string[]>([])
const orderHistory = ref<string[]>([])
const orderItemText = ref('')
const showOrderSuggestions = ref(false)

const linkedPrepItems = computed(() => {
  const linked: { name: string, drawerIndex: number, itemIndex: number }[] = []
  drawers.value.forEach((drawer, drawerIndex) => {
    drawer.items.forEach((item, itemIndex) => {
      if (item.linkedToOrder) {
        linked.push({ name: item.name, drawerIndex, itemIndex })
      }
    })
  })
  return linked
})

const displayOrderItems = computed(() => {
  const linkedNames = new Set(linkedPrepItems.value.map(i => i.name))
  const manualOnly = orderItems.value.filter(name => !linkedNames.has(name))
  return [...linkedPrepItems.value.map(i => i.name), ...manualOnly]
})

const isLinkedItem = (itemName: string) => {
  return linkedPrepItems.value.some(l => l.name === itemName)
}

const fetchOrderList = async () => {
  try {
    const items = await api<string[]>('/api/order-list', { cache: 'no-store' })
    orderItems.value = items || []
  } catch (error) {
    console.error('Failed to fetch order list', error)
  }
}

const fetchOrderHistory = async () => {
  try {
    const items = await api<string[]>('/api/order-history', { cache: 'no-store' })
    orderHistory.value = items || []
  } catch (error) {
    console.error('Failed to fetch order history', error)
  }
}

const saveOrderList = async () => {
  try {
    await api('/api/order-list', { method: 'POST', body: { items: orderItems.value } })
  } catch (error) {
    console.error('Failed to save order list', error)
  }
}

const saveToOrderHistory = async (item: string) => {
  try {
    await api('/api/order-history', { method: 'POST', body: { item } })
    await fetchOrderHistory()
  } catch (error) {
    console.error('Failed to save to order history', error)
  }
}

const filteredOrderSuggestions = computed(() => {
  const query = orderItemText.value.trim().toLowerCase()
  if (!query) return []

  const historyMatches = orderHistory.value
    .filter(item => item.toLowerCase().includes(query))
    .map(item => ({ name: item, source: 'History' }))

  const historyNames = new Set(historyMatches.map(m => m.name.toLowerCase()))
  const currentMatches = orderItems.value
    .filter(item => item.toLowerCase().includes(query) && !historyNames.has(item.toLowerCase()))
    .map(item => ({ name: item, source: 'Current' }))

  return [...historyMatches, ...currentMatches].slice(0, 8)
})

const addOrderItem = async (itemText?: string) => {
  const text = (itemText || orderItemText.value).trim()
  if (!text) return

  orderItems.value.push(text)
  orderItemText.value = ''
  showOrderSuggestions.value = false

  await Promise.all([saveToOrderHistory(text), saveOrderList()])
}

const removeOrderItem = (index: number) => {
  orderItems.value.splice(index, 1)
  saveOrderList()
}

const handleOrderItemClick = (itemName: string) => {
  if (isLinkedItem(itemName)) return

  const index = orderItems.value.indexOf(itemName)
  if (index !== -1) {
    removeOrderItem(index)
  }
}

const clearOrderList = () => {
  orderItems.value = []
  saveOrderList()
}

const hideOrderSuggestionsDelayed = () => {
  setTimeout(() => {
    showOrderSuggestions.value = false
  }, 150)
}

// Filter mode
const showSelectedOnly = ref(false)

const filteredDrawers = computed(() => {
  if (!showSelectedOnly.value) return drawers.value
  return drawers.value.map(drawer => ({
    ...drawer,
    items: drawer.items.filter(item => item.checked)
  })).filter(drawer => drawer.items.length > 0)
})

const selectedCount = computed(() => {
  return drawers.value.reduce((acc, drawer) => acc + drawer.items.filter(item => item.checked).length, 0)
})

// PDF Export
const exportPdf = () => {
  const doc = new jsPDF()
  const pageWidth = doc.internal.pageSize.getWidth()
  const margin = 20
  let y = margin

  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  const dateStr = tomorrow.toLocaleDateString('en-US', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  })

  doc.setFontSize(24)
  doc.setFont('helvetica', 'bold')
  doc.text('Prep List', pageWidth / 2, y, { align: 'center' })
  y += 12

  doc.setFontSize(12)
  doc.setFont('helvetica', 'normal')
  doc.text(dateStr, pageWidth / 2, y, { align: 'center' })
  y += 15

  doc.line(margin, y, pageWidth - margin, y)
  y += 10

  doc.setFontSize(14)
  const prepItems = drawers.value.flatMap(d => d.items).filter(i => i.checked)
  prepItems.forEach((item, i) => {
    if (y > 280) { doc.addPage(); y = margin }
    doc.rect(margin, y - 4, 5, 5)
    doc.text(`${i + 1}. ${item.name}`, margin + 8, y)
    y += 8
  })

  if (orderItems.value.length > 0) {
    y += 15
    if (y > 250) { doc.addPage(); y = margin }

    doc.setFontSize(24)
    doc.setFont('helvetica', 'bold')
    doc.text('Order List', pageWidth / 2, y, { align: 'center' })
    y += 12

    doc.setFontSize(12)
    doc.setFont('helvetica', 'normal')
    doc.text(dateStr, pageWidth / 2, y, { align: 'center' })
    y += 15

    doc.line(margin, y, pageWidth - margin, y)
    y += 10

    doc.setFontSize(14)
    orderItems.value.forEach((item, i) => {
      if (y > 280) { doc.addPage(); y = margin }
      doc.rect(margin, y - 4, 5, 5)
      doc.text(`${i + 1}. ${item}`, margin + 8, y)
      y += 8
    })
  }

  doc.save(`lists-${new Date().toISOString().split('T')[0]}.pdf`)
}

// Receipt PDF
const generateReceiptPdf = (title: string, items: string[]): string => {
  const itemHeight = 6
  const headerHeight = 30
  const height = headerHeight + (items.length * itemHeight) + 10

  const doc = new jsPDF({
    unit: 'mm',
    format: [72, Math.max(height, 50)]
  })

  const pageWidth = 72
  const margin = 4
  let y = 8

  doc.setFontSize(16)
  doc.setFont('helvetica', 'bold')
  doc.text(title, pageWidth / 2, y, { align: 'center' })
  y += 6

  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  doc.setFontSize(9)
  doc.setFont('helvetica', 'normal')
  doc.text(tomorrow.toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric'
  }), pageWidth / 2, y, { align: 'center' })
  y += 5

  doc.setLineWidth(0.3)
  doc.line(margin, y, pageWidth - margin, y)
  y += 5

  doc.setFontSize(10)
  items.forEach((item, i) => {
    doc.rect(margin, y - 3, 3, 3)
    const text = item.length > 28 ? item.substring(0, 26) + '...' : item
    doc.text(`${i + 1}. ${text}`, margin + 5, y)
    y += itemHeight
  })

  return doc.output('datauristring').split(',')[1]
}

const sendToPrinter = (pdfBase64: string) => {
  const callbackUrl = window.location.origin + window.location.pathname

  const params = new URLSearchParams({
    pdf: pdfBase64,
    size: '576',
    back: callbackUrl
  })

  const deepLink = `starpassprnt://v1/print/nopreview?${params.toString()}`

  const start = Date.now()
  window.location.href = deepLink

  setTimeout(() => {
    if (Date.now() - start < 3000) {
      if (confirm('Star PassPRNT app not found. Open App Store to install?')) {
        window.location.href = 'https://apps.apple.com/app/star-passprnt/id979827520'
      }
    }
  }, 2000)
}

const printPrepList = () => {
  const items = drawers.value.flatMap(d => d.items).filter(i => i.checked)
  if (items.length === 0) return
  const pdfBase64 = generateReceiptPdf('Prep List', items.map(i => i.name))
  sendToPrinter(pdfBase64)
}

const copyPrepListToClipboard = async () => {
  const items = drawers.value.flatMap(d => d.items).filter(i => i.checked)
  if (items.length === 0) return
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  const dateStr = tomorrow.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
  const header = `Prep List - ${dateStr}\n\n`
  const text = header + items.map(i => `- ${i.name}`).join('\n')
  await navigator.clipboard.writeText(text)
}

const printOrderList = () => {
  if (orderItems.value.length === 0) return
  const pdfBase64 = generateReceiptPdf('Order List', orderItems.value)
  sendToPrinter(pdfBase64)
}

// ============ NAVIGATION ============
const goToMenu = () => {
  currentView.value = 'menu'
}

const goToPrepList = async () => {
  currentView.value = 'prep-list'
  if (drawers.value.length === 0) {
    await fetchList()
  }
}

const goToRecipes = async () => {
  currentView.value = 'recipes'
  if (recipeCategories.value.length === 0) {
    await fetchRecipes()
  }
}

const goToOrderList = async () => {
  currentView.value = 'order-list'
  if (orderItems.value.length === 0) {
    await fetchOrderList()
  }
}

const linkedCount = computed(() => linkedPrepItems.value.length)

// ============ RECIPES ============
const setDefaultRecipeCategories = () => {
  recipeCategories.value = JSON.parse(JSON.stringify(DEFAULT_CATEGORIES))
}

const fetchRecipes = async () => {
  try {
    const data = await api('/api/recipes', { cache: 'no-store', query: { t: Date.now() } }) as RecipesBook | null
    console.log('Fetched recipes from KV:', data)
    if (data?.categories && data?.version === RECIPES_VERSION) {
      recipeCategories.value = data.categories
      return
    }
    console.log('No recipes or version mismatch, using defaults')
  } catch (error) {
    console.error('Failed to fetch recipes, using defaults', error)
  }
  setDefaultRecipeCategories()
}

const saveRecipes = async () => {
  savingRecipes.value = true
  console.log('Saving recipes to KV:', recipeCategories.value)
  try {
    await api('/api/recipes', { method: 'POST', body: { categories: recipeCategories.value, version: RECIPES_VERSION }, cache: 'no-store' })
    console.log('Recipes saved successfully')
  } catch (error) {
    console.error('Failed to save recipes', error)
  } finally {
    savingRecipes.value = false
  }
}

const autoSaveRecipes = () => {
  saveRecipes()
}

const openAddCategory = () => {
  editingCategoryIndex.value = null
  editingCategory.value = { name: '', icon: 'i-heroicons-beaker' }
  showRecipeCategoryModal.value = true
}

const openEditCategory = (index: number) => {
  const category = recipeCategories.value[index]
  editingCategoryIndex.value = index
  editingCategory.value = { name: category.name, icon: category.icon }
  showRecipeCategoryModal.value = true
}

const saveCategory = () => {
  if (!editingCategory.value.name.trim()) return
  if (editingCategoryIndex.value === null) {
    recipeCategories.value.push({
      id: `cat-${Date.now()}`,
      name: editingCategory.value.name.trim(),
      icon: editingCategory.value.icon,
      recipes: []
    })
  } else {
    recipeCategories.value[editingCategoryIndex.value].name = editingCategory.value.name.trim()
    recipeCategories.value[editingCategoryIndex.value].icon = editingCategory.value.icon
  }
  showRecipeCategoryModal.value = false
  autoSaveRecipes()
}

const deleteCategory = (index: number) => {
  recipeCategories.value.splice(index, 1)
  autoSaveRecipes()
}

const openAddRecipe = (categoryIndex: number) => {
  editingCategoryIndex.value = categoryIndex
  editingRecipeIndex.value = null
  editingRecipe.value = { name: '', ingredients: [''], instructions: '' }
  editingSteps.value = ['']
  showRecipeModal.value = true
}

const openEditRecipe = (categoryIndex: number, recipeIndex: number) => {
  const recipe = recipeCategories.value[categoryIndex].recipes[recipeIndex]
  editingCategoryIndex.value = categoryIndex
  editingRecipeIndex.value = recipeIndex
  editingRecipe.value = {
    name: recipe.name,
    ingredients: [...recipe.ingredients],
    instructions: recipe.instructions
  }
  const steps = recipe.instructions.split('\n').filter(s => s.trim())
  editingSteps.value = steps.length > 0 ? steps : ['']
  showRecipeModal.value = true
}

const saveRecipe = () => {
  if (editingCategoryIndex.value === null || !editingRecipe.value.name.trim()) return
  const filteredIngredients = editingRecipe.value.ingredients.filter(i => i.trim())
  const filteredSteps = editingSteps.value.filter(s => s.trim())
  const instructions = filteredSteps.join('\n')
  if (editingRecipeIndex.value === null) {
    recipeCategories.value[editingCategoryIndex.value].recipes.push({
      id: `recipe-${Date.now()}`,
      name: editingRecipe.value.name.trim(),
      ingredients: filteredIngredients,
      instructions
    })
  } else {
    const recipe = recipeCategories.value[editingCategoryIndex.value].recipes[editingRecipeIndex.value]
    recipe.name = editingRecipe.value.name.trim()
    recipe.ingredients = filteredIngredients
    recipe.instructions = instructions
  }
  showRecipeModal.value = false
  autoSaveRecipes()
}

const deleteRecipe = (categoryIndex: number, recipeIndex: number) => {
  recipeCategories.value[categoryIndex].recipes.splice(recipeIndex, 1)
  autoSaveRecipes()
}

const addIngredient = () => {
  editingRecipe.value.ingredients.push('')
}

const removeIngredient = (index: number) => {
  editingRecipe.value.ingredients.splice(index, 1)
  if (editingRecipe.value.ingredients.length === 0) {
    editingRecipe.value.ingredients.push('')
  }
}

const addEditStep = () => {
  editingSteps.value.push('')
}

const removeEditStep = (index: number) => {
  if (editingSteps.value.length > 1) {
    editingSteps.value.splice(index, 1)
  } else {
    editingSteps.value[0] = ''
  }
}

const handleEditStepKeydown = (event: KeyboardEvent, index: number) => {
  if (event.key === 'Enter') {
    event.preventDefault()
    if (editingSteps.value[index].trim()) {
      editingSteps.value.splice(index + 1, 0, '')
      nextTick(() => {
        const inputs = document.querySelectorAll('[data-edit-step-input]')
        const nextInput = inputs[index + 1] as HTMLInputElement
        nextInput?.focus()
      })
    }
  }
}

const handleEditIngredientKeydown = (event: KeyboardEvent, index: number) => {
  if (event.key === 'Enter') {
    event.preventDefault()
    if (editingRecipe.value.ingredients[index].trim()) {
      editingRecipe.value.ingredients.splice(index + 1, 0, '')
      nextTick(() => {
        const inputs = document.querySelectorAll('[data-edit-ingredient-input]')
        const nextInput = inputs[index + 1] as HTMLInputElement
        nextInput?.focus()
      })
    }
  }
}

const toggleRecipeExpand = (recipeId: string) => {
  expandedRecipeId.value = expandedRecipeId.value === recipeId ? null : recipeId
}

const updatePrepComment = (categoryIndex: number, recipeIndex: number, comment: string) => {
  const recipe = recipeCategories.value[categoryIndex].recipes[recipeIndex]
  recipe.prepComment = comment || undefined
  autoSaveRecipes()
}

const showStepCommentModal = ref(false)
const editingStepComment = ref({
  categoryIndex: 0,
  recipeIndex: 0,
  stepIndex: 0,
  stepText: '',
  comment: ''
})

const openStepCommentModal = (categoryIndex: number, recipeIndex: number, stepIndex: number, stepText: string) => {
  const recipe = recipeCategories.value[categoryIndex].recipes[recipeIndex]
  editingStepComment.value = {
    categoryIndex,
    recipeIndex,
    stepIndex,
    stepText,
    comment: recipe.stepComments?.[stepIndex] || ''
  }
  showStepCommentModal.value = true
}

const saveStepComment = () => {
  const { categoryIndex, recipeIndex, stepIndex, comment } = editingStepComment.value
  const recipe = recipeCategories.value[categoryIndex].recipes[recipeIndex]

  if (!recipe.stepComments) {
    recipe.stepComments = {}
  }

  if (comment.trim()) {
    recipe.stepComments[stepIndex] = comment.trim()
  } else {
    delete recipe.stepComments[stepIndex]
    if (Object.keys(recipe.stepComments).length === 0) {
      recipe.stepComments = undefined
    }
  }

  showStepCommentModal.value = false
  autoSaveRecipes()
}

const openCreateRecipeModal = () => {
  createRecipeName.value = ''
  createRecipeCategoryId.value = recipeCategories.value[0]?.id || null
  createIngredients.value = ['']
  createSteps.value = ['']
  createError.value = ''
  importUrl.value = ''
  importLoading.value = false
  showCreateRecipeModal.value = true
}

const populateRecipeForm = (data: { name?: string, ingredients: string[], instructions: string }) => {
  if (data.name) {
    createRecipeName.value = data.name
  }
  if (data.ingredients.length > 0) {
    createIngredients.value = [...data.ingredients, '']
  }
  if (data.instructions) {
    const steps = data.instructions.split('\n').filter(s => s.trim())
    if (steps.length > 0) {
      createSteps.value = [...steps, '']
    }
  }
}

const importFromUrl = async () => {
  if (!importUrl.value.trim()) {
    createError.value = 'Please enter a URL'
    return
  }

  importLoading.value = true
  createError.value = ''

  try {
    const result = await api('/api/parse-recipe-url', {
      method: 'POST',
      body: { url: importUrl.value.trim() }
    }) as { name: string, ingredients: string[], instructions: string }

    populateRecipeForm(result)
    importUrl.value = ''
  } catch (error: unknown) {
    console.error('URL import failed:', error)
    const fetchError = error as { data?: { message?: string } }
    createError.value = fetchError?.data?.message || (error instanceof Error ? error.message : 'Failed to import from URL. Please try again.')
  } finally {
    importLoading.value = false
  }
}

const handleIngredientKeydown = (event: KeyboardEvent, index: number) => {
  if (event.key === 'Enter') {
    event.preventDefault()
    if (createIngredients.value[index].trim()) {
      createIngredients.value.splice(index + 1, 0, '')
      nextTick(() => {
        const inputs = document.querySelectorAll('[data-ingredient-input]')
        const nextInput = inputs[index + 1] as HTMLInputElement
        nextInput?.focus()
      })
    }
  }
}

const handleStepKeydown = (event: KeyboardEvent, index: number) => {
  if (event.key === 'Enter') {
    event.preventDefault()
    if (createSteps.value[index].trim()) {
      createSteps.value.splice(index + 1, 0, '')
      nextTick(() => {
        const inputs = document.querySelectorAll('[data-step-input]')
        const nextInput = inputs[index + 1] as HTMLInputElement
        nextInput?.focus()
      })
    }
  }
}

const removeCreateIngredient = (index: number) => {
  if (createIngredients.value.length > 1) {
    createIngredients.value.splice(index, 1)
  } else {
    createIngredients.value[0] = ''
  }
}

const removeCreateStep = (index: number) => {
  if (createSteps.value.length > 1) {
    createSteps.value.splice(index, 1)
  } else {
    createSteps.value[0] = ''
  }
}

const saveCreatedRecipe = () => {
  createError.value = ''

  if (!createRecipeName.value.trim()) {
    createError.value = 'Please enter a recipe name.'
    return
  }
  if (!createRecipeCategoryId.value) {
    createError.value = 'Please select a category.'
    return
  }

  const filteredIngredients = createIngredients.value.filter(i => i.trim())
  const filteredSteps = createSteps.value.filter(s => s.trim())

  if (filteredIngredients.length === 0) {
    createError.value = 'Please add at least one ingredient.'
    return
  }

  const categoryIndex = recipeCategories.value.findIndex(c => c.id === createRecipeCategoryId.value)
  if (categoryIndex === -1) return

  recipeCategories.value[categoryIndex].recipes.push({
    id: `recipe-${Date.now()}`,
    name: createRecipeName.value.trim(),
    ingredients: filteredIngredients,
    instructions: filteredSteps.join('\n')
  })

  showCreateRecipeModal.value = false
  autoSaveRecipes()
}

const generateRecipePdf = (recipe: Recipe): string => {
  const ingredientHeight = recipe.ingredients.length * 5
  const steps = getRecipeSteps(recipe.instructions)
  const prepCommentHeight = recipe.prepComment ? 15 : 0
  let stepCommentsHeight = 0
  if (recipe.stepComments) {
    Object.keys(recipe.stepComments).forEach(() => {
      stepCommentsHeight += 8
    })
  }
  const instructionLines = Math.ceil(recipe.instructions.length / 35)
  const instructionHeight = instructionLines * 5
  const totalHeight = 45 + prepCommentHeight + ingredientHeight + instructionHeight + stepCommentsHeight + 20

  const doc = new jsPDF({
    unit: 'mm',
    format: [72, Math.max(totalHeight, 80)]
  })

  const pageWidth = 72
  const margin = 4
  let y = 8

  doc.setFontSize(14)
  doc.setFont('helvetica', 'bold')
  doc.text(recipe.name, pageWidth / 2, y, { align: 'center' })
  y += 8

  doc.setLineWidth(0.3)
  doc.line(margin, y, pageWidth - margin, y)
  y += 5

  if (recipe.prepComment) {
    doc.setFontSize(8)
    doc.setFont('helvetica', 'italic')
    const commentLines = doc.splitTextToSize(`* ${recipe.prepComment}`, pageWidth - (margin * 2))
    doc.text(commentLines, margin, y)
    y += commentLines.length * 4 + 3
  }

  doc.setFontSize(10)
  doc.setFont('helvetica', 'bold')
  doc.text('INGREDIENTS', margin, y)
  y += 5

  doc.setFontSize(9)
  doc.setFont('helvetica', 'normal')
  recipe.ingredients.forEach(ingredient => {
    const text = ingredient.length > 32 ? ingredient.substring(0, 30) + '...' : ingredient
    doc.text(`- ${text}`, margin, y)
    y += 5
  })

  y += 3

  doc.setFontSize(10)
  doc.setFont('helvetica', 'bold')
  doc.text('INSTRUCTIONS', margin, y)
  y += 5

  doc.setFontSize(9)
  doc.setFont('helvetica', 'normal')
  steps.forEach((step, index) => {
    const hasComment = recipe.stepComments?.[index]
    const prefix = hasComment ? '• ' : `${index + 1}. `
    const stepText = step.length > 60 ? step.substring(0, 58) + '...' : step
    const stepLines = doc.splitTextToSize(`${prefix}${stepText}`, pageWidth - (margin * 2))
    doc.text(stepLines, margin, y)
    y += stepLines.length * 4

    if (hasComment) {
      doc.setFontSize(7)
      doc.setFont('helvetica', 'italic')
      const commentText = recipe.stepComments![index]
      const truncatedComment = commentText.length > 50 ? commentText.substring(0, 48) + '...' : commentText
      doc.text(`  → ${truncatedComment}`, margin + 2, y)
      y += 4
      doc.setFontSize(9)
      doc.setFont('helvetica', 'normal')
    }
    y += 1
  })

  return doc.output('datauristring').split(',')[1]
}

const printRecipe = (recipe: Recipe) => {
  const pdfBase64 = generateRecipePdf(recipe)
  sendToPrinter(pdfBase64)
}

const parsedIngredientCache = ref<Map<string, string>>(new Map())

const getItemName = async (ingredient: string): Promise<string> => {
  if (parsedIngredientCache.value.has(ingredient)) {
    return parsedIngredientCache.value.get(ingredient)!
  }

  try {
    const { item } = await api('/api/parse-ingredient', {
      method: 'POST',
      body: { ingredient }
    })
    parsedIngredientCache.value.set(ingredient, item)
    return item
  }
  catch {
    return ingredient.trim()
  }
}

const isIngredientInOrder = (ingredient: string) => {
  const parsed = parsedIngredientCache.value.get(ingredient)
  if (parsed) {
    return orderItems.value.includes(parsed)
  }
  return orderItems.value.includes(ingredient)
}

const toggleIngredientInOrder = async (ingredient: string) => {
  const itemName = await getItemName(ingredient)
  const index = orderItems.value.indexOf(itemName)
  if (index >= 0) {
    orderItems.value.splice(index, 1)
    await saveOrderList()
  } else {
    await addOrderItem(itemName)
  }
}

const isStepInPrep = (step: string) => {
  const otherDrawer = drawers.value.find(d => d.name === 'Other')
  if (!otherDrawer) return false
  return otherDrawer.items.some(item => item.name === step)
}

const toggleStepInPrep = async (step: string) => {
  let otherDrawer = drawers.value.find(d => d.name === 'Other')

  if (otherDrawer) {
    const itemIndex = otherDrawer.items.findIndex(item => item.name === step)
    if (itemIndex >= 0) {
      otherDrawer.items.splice(itemIndex, 1)
      return
    }
  }

  await addCustomItem(step)
}

const getRecipeSteps = (instructions: string): string[] => {
  if (!instructions) return []
  const steps = instructions.split('\n').map(s => s.trim()).filter(s => s.length > 0)
  return steps.length > 0 ? steps : [instructions]
}

const areAllIngredientsSelected = (recipe: Recipe) => {
  if (recipe.ingredients.length === 0) return false
  return recipe.ingredients.every(ing => isIngredientInOrder(ing))
}

const toggleAllIngredients = async (recipe: Recipe) => {
  const parsedItems = await Promise.all(
    recipe.ingredients.map(ing => getItemName(ing))
  )

  const allSelected = parsedItems.every(item => orderItems.value.includes(item))

  if (allSelected) {
    for (const item of parsedItems) {
      const index = orderItems.value.indexOf(item)
      if (index >= 0) {
        orderItems.value.splice(index, 1)
      }
    }
    await saveOrderList()
  } else {
    for (const item of parsedItems) {
      if (!orderItems.value.includes(item)) {
        await addOrderItem(item)
      }
    }
  }
}

const areAllStepsSelected = (recipe: Recipe) => {
  const steps = getRecipeSteps(recipe.instructions)
  if (steps.length === 0) return false
  return steps.every(step => isStepInPrep(step))
}

const toggleAllSteps = async (recipe: Recipe) => {
  const steps = getRecipeSteps(recipe.instructions)
  if (areAllStepsSelected(recipe)) {
    const otherDrawer = drawers.value.find(d => d.name === 'Other')
    if (otherDrawer) {
      for (const step of steps) {
        const itemIndex = otherDrawer.items.findIndex(item => item.name === step)
        if (itemIndex >= 0) {
          otherDrawer.items.splice(itemIndex, 1)
        }
      }
    }
  } else {
    for (const step of steps) {
      if (!isStepInPrep(step)) {
        await addCustomItem(step)
      }
    }
  }
}

const isWholeRecipeSelected = (recipe: Recipe) => {
  return areAllIngredientsSelected(recipe) && areAllStepsSelected(recipe)
}

const toggleWholeRecipe = async (recipe: Recipe) => {
  if (isWholeRecipeSelected(recipe)) {
    await toggleAllIngredients(recipe)
    await toggleAllSteps(recipe)
  } else {
    if (!areAllIngredientsSelected(recipe)) {
      await toggleAllIngredients(recipe)
    }
    if (!areAllStepsSelected(recipe)) {
      await toggleAllSteps(recipe)
    }
  }
}

const clearAllFromRecipes = async () => {
  orderItems.value = []
  await saveOrderList()

  const otherDrawer = drawers.value.find(d => d.name === 'Other')
  if (otherDrawer) {
    otherDrawer.items = []
  }

  for (const drawer of drawers.value) {
    for (const item of drawer.items) {
      item.checked = false
    }
  }
}

const exitRecipesEditMode = async () => {
  recipesEditMode.value = false
  await saveRecipes()
}

// Drawer CRUD
const openAddDrawer = () => {
  editingDrawerIndex.value = null
  editingValue.value = { name: '', icon: 'i-heroicons-cube' }
  showDrawerModal.value = true
}

const openEditDrawer = (index: number) => {
  const drawer = drawers.value[index]
  editingDrawerIndex.value = index
  editingValue.value = { name: drawer.name, icon: drawer.icon || 'i-heroicons-cube' }
  showDrawerModal.value = true
}

const saveDrawer = () => {
  if (!editingValue.value.name.trim()) return
  if (editingDrawerIndex.value === null) {
    drawers.value.push({
      name: editingValue.value.name.trim(),
      icon: editingValue.value.icon,
      items: []
    })
  } else {
    drawers.value[editingDrawerIndex.value].name = editingValue.value.name.trim()
    drawers.value[editingDrawerIndex.value].icon = editingValue.value.icon
  }
  showDrawerModal.value = false
  autoSaveList()
}

// Item CRUD
const newItemInputs = ref<string[]>([''])

const openAddItem = (drawerIndex: number) => {
  editingDrawerIndex.value = drawerIndex
  editingItemIndex.value = null
  editingValue.value = { name: '', icon: '' }
  newItemInputs.value = ['']
  showItemModal.value = true
}

const openEditItem = (drawerIndex: number, itemIndex: number) => {
  editingDrawerIndex.value = drawerIndex
  editingItemIndex.value = itemIndex
  editingValue.value = { name: drawers.value[drawerIndex].items[itemIndex].name, icon: '' }
  showItemModal.value = true
}

const handleNewItemKeydown = (event: KeyboardEvent, index: number) => {
  if (event.key === 'Enter') {
    event.preventDefault()
    if (newItemInputs.value[index].trim()) {
      newItemInputs.value.splice(index + 1, 0, '')
      nextTick(() => {
        const inputs = document.querySelectorAll('[data-new-item-input]')
        const nextInput = inputs[index + 1] as HTMLInputElement
        nextInput?.focus()
      })
    }
  }
}

const removeNewItemInput = (index: number) => {
  if (newItemInputs.value.length > 1) {
    newItemInputs.value.splice(index, 1)
  } else {
    newItemInputs.value[0] = ''
  }
}

const saveItem = () => {
  if (editingDrawerIndex.value === null) return

  if (editingItemIndex.value === null) {
    const itemsToAdd = newItemInputs.value.filter(item => item.trim())
    if (itemsToAdd.length === 0) return

    for (const itemName of itemsToAdd) {
      drawers.value[editingDrawerIndex.value].items.push({
        name: itemName.trim(),
        checked: false
      })
    }
  } else {
    if (!editingValue.value.name.trim()) return
    drawers.value[editingDrawerIndex.value].items[editingItemIndex.value].name = editingValue.value.name.trim()
  }
  showItemModal.value = false
  autoSaveList()
}

const deleteDrawer = (drawerIndex: number) => {
  drawers.value.splice(drawerIndex, 1)
  autoSaveList()
}

const deleteItem = (drawerIndex: number, itemIndex: number) => {
  drawers.value[drawerIndex].items.splice(itemIndex, 1)
  autoSaveList()
}

const moveDrawerUp = (index: number) => {
  if (index > 0) {
    const temp = drawers.value[index]
    drawers.value[index] = drawers.value[index - 1]
    drawers.value[index - 1] = temp
    autoSaveList()
  }
}

const moveDrawerDown = (index: number) => {
  if (index < drawers.value.length - 1) {
    const temp = drawers.value[index]
    drawers.value[index] = drawers.value[index + 1]
    drawers.value[index + 1] = temp
    autoSaveList()
  }
}

onMounted(checkAuth)
</script>

<template>
  <!-- PIN Entry -->
  <UMain v-if="!authenticated" class="flex items-center justify-center min-h-screen bg-default">
    <div class="flex flex-col items-center gap-4 p-6">
      <div class="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-2">
        <UIcon name="i-heroicons-lock-closed" class="w-8 h-8 text-primary" />
      </div>
      <h2 class="text-xl font-semibold text-highlighted">Enter PIN</h2>
      <UPinInput
        v-model="pin"
        :length="6"
        type="number"
        mask
        otp
        placeholder="○"
        size="xl"
        :disabled="loading"
        @complete="onPinComplete"
      />
      <p v-if="loading" class="text-sm text-muted">Verifying...</p>
      <p v-else-if="pinError" role="alert" class="text-sm text-error">{{ pinError }}</p>
    </div>
  </UMain>

  <!-- Main Menu -->
  <UMain v-else-if="currentView === 'menu'" class="flex items-center justify-center min-h-screen bg-muted">
    <div class="w-full max-w-md p-6 space-y-6">
      <!-- Header -->
      <div class="text-center space-y-2">
        <h1 class="text-3xl font-bold text-highlighted">Prep List</h1>
        <p class="text-muted">Kitchen management made simple</p>
      </div>

      <!-- Menu Cards -->
      <div class="space-y-3">
        <!-- Prep Station -->
        <button
          class="w-full p-4 rounded-xl bg-elevated border border-default hover:border-primary/50 transition-all group text-left"
          @click="goToPrepList"
        >
          <div class="flex items-center gap-4">
            <div class="w-12 h-12 rounded-xl bg-green-500/10 flex items-center justify-center group-hover:bg-green-500/20 transition-colors">
              <UIcon name="i-heroicons-clipboard-document-check" class="w-6 h-6 text-green-600" />
            </div>
            <div class="flex-1">
              <h2 class="font-semibold text-highlighted">Prep List</h2>
              <p class="text-sm text-muted">{{ selectedCount }} items selected</p>
            </div>
            <UIcon name="i-heroicons-chevron-right" class="w-5 h-5 text-dimmed group-hover:text-primary transition-colors" />
          </div>
        </button>

        <!-- Order Station -->
        <button
          class="w-full p-4 rounded-xl bg-elevated border border-default hover:border-amber-500/50 transition-all group text-left"
          @click="goToOrderList"
        >
          <div class="flex items-center gap-4">
            <div class="w-12 h-12 rounded-xl bg-amber-500/10 flex items-center justify-center group-hover:bg-amber-500/20 transition-colors">
              <UIcon name="i-heroicons-shopping-cart" class="w-6 h-6 text-amber-600" />
            </div>
            <div class="flex-1">
              <h2 class="font-semibold text-highlighted">Order List</h2>
              <p class="text-sm text-muted">{{ displayOrderItems.length }} items to order</p>
            </div>
            <UIcon name="i-heroicons-chevron-right" class="w-5 h-5 text-dimmed group-hover:text-amber-500 transition-colors" />
          </div>
        </button>

        <!-- Recipes -->
        <button
          class="w-full p-4 rounded-xl bg-elevated border border-default hover:border-teal-500/50 transition-all group text-left"
          @click="goToRecipes"
        >
          <div class="flex items-center gap-4">
            <div class="w-12 h-12 rounded-xl bg-teal-500/10 flex items-center justify-center group-hover:bg-teal-500/20 transition-colors">
              <UIcon name="i-heroicons-book-open" class="w-6 h-6 text-teal-600" />
            </div>
            <div class="flex-1">
              <h2 class="font-semibold text-highlighted">Recipes</h2>
              <p class="text-sm text-muted">{{ recipeCategories.length }} categories</p>
            </div>
            <UIcon name="i-heroicons-chevron-right" class="w-5 h-5 text-dimmed group-hover:text-teal-500 transition-colors" />
          </div>
        </button>
      </div>

      <!-- Status Summary -->
      <div class="flex items-center justify-center gap-6 pt-4 border-t border-default">
        <div class="flex items-center gap-2">
          <span class="status-dot status-dot-prep"></span>
          <span class="text-sm text-muted">Prep: <span class="font-medium text-highlighted">{{ selectedCount }}</span></span>
        </div>
        <div class="flex items-center gap-2">
          <span class="status-dot status-dot-order"></span>
          <span class="text-sm text-muted">Order: <span class="font-medium text-highlighted">{{ displayOrderItems.length }}</span></span>
        </div>
        <div class="flex items-center gap-2">
          <span class="status-dot status-dot-linked"></span>
          <span class="text-sm text-muted">Linked: <span class="font-medium text-highlighted">{{ linkedCount }}</span></span>
        </div>
      </div>
    </div>
  </UMain>

  <!-- Prep List View -->
  <UMain v-else-if="currentView === 'prep-list'" class="min-h-screen bg-muted pb-20">
    <!-- Header -->
    <header class="sticky top-0 z-30 bg-elevated border-b border-default">
      <div class="flex items-center h-14 px-4">
        <button class="p-2 -ml-2 hover:bg-accented rounded-lg transition-colors" @click="goToMenu">
          <UIcon name="i-heroicons-arrow-left" class="w-5 h-5 text-default" />
        </button>
        <h1 class="flex-1 text-center font-semibold text-highlighted">Prep List</h1>
        <div class="w-9"></div>
      </div>

      <!-- Tabs -->
      <nav class="flex border-t border-default">
        <button class="nav-tab nav-tab-active flex-1">
          <span class="flex items-center justify-center gap-2">
            <UIcon name="i-heroicons-clipboard-document-check" class="w-4 h-4" />
            Prep
            <span class="text-xs bg-green-500/10 text-green-600 px-2 py-0.5 rounded-full font-medium">{{ selectedCount }}</span>
          </span>
        </button>
        <button class="nav-tab flex-1" @click="goToOrderList">
          <span class="flex items-center justify-center gap-2">
            <UIcon name="i-heroicons-shopping-cart" class="w-4 h-4" />
            Order
            <span class="text-xs bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded-full">{{ displayOrderItems.length }}</span>
          </span>
        </button>
        <button class="nav-tab flex-1" @click="goToRecipes">
          <span class="flex items-center justify-center gap-2">
            <UIcon name="i-heroicons-book-open" class="w-4 h-4" />
            Recipes
          </span>
        </button>
      </nav>

      <!-- Action Bar -->
      <div class="flex items-center gap-2 px-4 py-2 bg-muted">
        <template v-if="editMode">
          <UButton icon="i-heroicons-check" size="sm" color="primary" :loading="saving" @click="exitEditMode">
            Done
          </UButton>
        </template>
        <template v-else>
          <UButton
            :icon="showSelectedOnly ? 'i-heroicons-eye' : 'i-heroicons-eye-slash'"
            size="sm"
            :color="showSelectedOnly ? 'primary' : 'neutral'"
            :variant="showSelectedOnly ? 'solid' : 'ghost'"
            @click="showSelectedOnly = !showSelectedOnly"
          >
            {{ selectedCount }}
          </UButton>
          <UButton
            v-if="!showSelectedOnly"
            icon="i-heroicons-x-circle"
            size="sm"
            color="neutral"
            variant="ghost"
            :disabled="selectedCount === 0"
            @click="clearAll"
          >
            Clear
          </UButton>
          <div class="flex-1"></div>
          <UButton icon="i-heroicons-arrows-pointing-out" size="sm" color="neutral" variant="ghost" @click="expandAllDrawers" />
          <UButton icon="i-heroicons-arrows-pointing-in" size="sm" color="neutral" variant="ghost" @click="collapseAllDrawers" />
          <UButton icon="i-heroicons-pencil-square" size="sm" color="neutral" variant="ghost" @click="editMode = true">
            Edit
          </UButton>
        </template>
      </div>
    </header>

    <!-- Content -->
    <div class="p-4 space-y-4">
      <!-- Quick Add -->
      <div v-if="!editMode && !showSelectedOnly" class="relative">
        <div class="flex gap-2">
          <div class="relative flex-1">
            <UInput
              v-model="customItemText"
              :maxlength="CUSTOM_ITEM_MAX_LENGTH"
              placeholder="Add custom item..."
              size="lg"
              icon="i-heroicons-plus"
              @focus="showSuggestions = true"
              @blur="hideSuggestionsDelayed"
              @keyup.enter="addCustomItem()"
            />
            <!-- Suggestions -->
            <div
              v-if="showSuggestions && filteredSuggestions.length > 0"
              class="absolute z-20 w-full mt-1 bg-elevated border border-default rounded-lg shadow-lg overflow-hidden"
            >
              <button
                v-for="suggestion in filteredSuggestions"
                :key="`${suggestion.source}-${suggestion.name}`"
                class="w-full px-4 py-3 text-left text-sm hover:bg-accented transition-colors flex justify-between items-center"
                :class="{ 'bg-accented': suggestion.name.toLowerCase() === customItemText.trim().toLowerCase() }"
                @mousedown.prevent="selectSuggestion(suggestion)"
              >
                <span class="text-highlighted">{{ suggestion.name }}</span>
                <span class="text-xs text-dimmed">{{ suggestion.source }}</span>
              </button>
            </div>
          </div>
          <UButton icon="i-heroicons-plus" color="primary" size="lg" :disabled="!customItemText.trim()" @click="addCustomItem()">
            Add
          </UButton>
        </div>
      </div>

      <!-- Drawers -->
      <div class="space-y-3">
        <template v-for="(drawer, drawerIndex) in (editMode ? drawers : filteredDrawers)" :key="drawer.name">
          <div
            v-if="editMode || drawer.items.length > 0"
            class="drawer-card rounded-xl overflow-hidden"
            :class="[getDrawerColor(drawerIndex), editMode ? 'bg-[var(--cat-color)] border border-white/20' : 'bg-elevated border border-default']"
          >
            <!-- Drawer Header -->
            <button
              class="w-full flex items-center justify-between px-4 py-3"
              :class="editMode ? 'bg-black/10' : 'drawer-header'"
              @click="!editMode && toggleDrawerExpanded(drawer.name)"
            >
              <div class="flex items-center gap-3">
                <!-- Reorder in edit mode -->
                <div v-if="editMode" class="flex flex-col -my-1" @click.stop>
                  <button
                    class="p-0.5 hover:bg-white/10 rounded disabled:opacity-30"
                    :disabled="drawerIndex === 0"
                    @click="moveDrawerUp(drawerIndex)"
                  >
                    <UIcon name="i-heroicons-chevron-up" class="w-4 h-4 text-white" />
                  </button>
                  <button
                    class="p-0.5 hover:bg-white/10 rounded disabled:opacity-30"
                    :disabled="drawerIndex === drawers.length - 1"
                    @click="moveDrawerDown(drawerIndex)"
                  >
                    <UIcon name="i-heroicons-chevron-down" class="w-4 h-4 text-white" />
                  </button>
                </div>
                <UIcon v-if="drawer.icon" :name="drawer.icon" class="w-5 h-5" :class="editMode ? 'text-white' : 'drawer-header-text'" />
                <span class="font-semibold" :class="editMode ? 'text-white' : 'drawer-header-text'">{{ drawer.name }}</span>
                <span :class="editMode ? 'text-xs px-2 py-0.5 rounded-full bg-white/20 text-white font-medium' : 'counter-badge'">
                  {{ drawer.items.filter(i => i.checked).length }}/{{ drawer.items.length }}
                </span>
              </div>
              <div class="flex items-center gap-2">
                <template v-if="editMode">
                  <button class="p-1.5 hover:bg-white/10 rounded-lg" @click.stop="openEditDrawer(drawerIndex)">
                    <UIcon name="i-heroicons-pencil" class="w-4 h-4 text-white/70" />
                  </button>
                  <button class="p-1.5 hover:bg-white/10 rounded-lg" @click.stop="deleteDrawer(drawerIndex)">
                    <UIcon name="i-heroicons-trash" class="w-4 h-4 text-white/70" />
                  </button>
                </template>
                <UIcon
                  v-else
                  :name="isDrawerExpanded(drawer.name) ? 'i-heroicons-chevron-up' : 'i-heroicons-chevron-down'"
                  class="w-5 h-5 text-muted transition-transform"
                />
              </div>
            </button>

            <!-- Drawer Items -->
            <div v-if="editMode || isDrawerExpanded(drawer.name)" :class="editMode ? 'border-t border-white/20 bg-black/10' : 'border-t border-default'">
              <div v-for="(item, itemIndex) in drawer.items" :key="item.name" class="item-row" :class="{ 'item-checked': item.checked }">
                <div class="flex items-center gap-3 px-4 py-3">
                  <template v-if="editMode">
                    <UButton
                      :icon="item.linkedToOrder ? 'i-heroicons-link' : 'i-heroicons-link-slash'"
                      size="xs"
                      :variant="item.linkedToOrder ? 'solid' : 'ghost'"
                      :color="item.linkedToOrder ? 'warning' : 'neutral'"
                      @click="toggleItemLink(drawerIndex, itemIndex)"
                    />
                    <span class="flex-1 text-white font-medium">{{ item.name }}</span>
                    <button class="p-1.5 hover:bg-white/10 rounded-lg" @click="openEditItem(drawerIndex, itemIndex)">
                      <UIcon name="i-heroicons-pencil" class="w-4 h-4 text-white/70" />
                    </button>
                    <button class="p-1.5 hover:bg-white/10 rounded-lg" @click="deleteItem(drawerIndex, itemIndex)">
                      <UIcon name="i-heroicons-trash" class="w-4 h-4 text-white/70" />
                    </button>
                  </template>
                  <template v-else>
                    <UCheckbox
                      :model-value="item.checked"
                      size="lg"
                      @update:model-value="toggleItem(drawer.name, item.name)"
                    />
                    <span class="flex-1 item-label text-default" :class="{ 'line-through text-muted': item.checked }">
                      {{ item.name }}
                    </span>
                    <div v-if="item.linkedToOrder" class="flex items-center gap-1 text-amber-500">
                      <UIcon name="i-heroicons-link" class="w-4 h-4" />
                      <span class="text-xs font-medium">ORDER</span>
                    </div>
                  </template>
                </div>
              </div>

              <!-- Add item button -->
              <button
                v-if="editMode"
                class="w-full px-4 py-3 text-left text-sm text-white/70 hover:text-white hover:bg-white/10 transition-colors flex items-center gap-2 border-t border-white/10"
                @click="openAddItem(drawerIndex)"
              >
                <UIcon name="i-heroicons-plus" class="w-4 h-4" />
                Add Item
              </button>

              <!-- Empty state -->
              <div v-if="drawer.items.length === 0 && !editMode" class="empty-state">
                No items in this drawer
              </div>
            </div>

            <!-- Collapsed preview -->
            <div
              v-if="!editMode && !isDrawerExpanded(drawer.name) && drawer.items.some(i => i.checked)"
              class="px-4 py-2 border-t border-default bg-muted"
            >
              <div class="flex flex-wrap gap-1.5">
                <span
                  v-for="item in drawer.items.filter(i => i.checked).slice(0, 5)"
                  :key="item.name"
                  class="text-xs px-2 py-1 rounded-full bg-neutral-200 dark:bg-neutral-700 text-default"
                >
                  {{ item.name }}
                </span>
                <span v-if="drawer.items.filter(i => i.checked).length > 5" class="text-xs px-2 py-1 text-muted">
                  +{{ drawer.items.filter(i => i.checked).length - 5 }} more
                </span>
              </div>
            </div>
          </div>
        </template>

        <!-- Add Drawer button -->
        <button
          v-if="editMode"
          class="w-full p-4 rounded-xl border-2 border-dashed border-default hover:border-primary/50 text-muted hover:text-primary transition-colors flex items-center justify-center gap-2"
          @click="openAddDrawer"
        >
          <UIcon name="i-heroicons-plus" class="w-5 h-5" />
          Add New Drawer
        </button>
      </div>
    </div>

    <!-- Bottom Action Bar -->
    <div class="fixed bottom-0 left-0 right-0 bg-elevated border-t border-default px-4 py-3 flex items-center justify-between">
      <div class="flex items-center gap-4">
        <div class="flex items-center gap-2">
          <span class="status-dot status-dot-prep"></span>
          <span class="text-sm"><span class="font-medium">{{ selectedCount }}</span> prep</span>
        </div>
        <div class="flex items-center gap-2">
          <span class="status-dot status-dot-linked"></span>
          <span class="text-sm"><span class="font-medium">{{ linkedCount }}</span> linked</span>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <UButton icon="i-heroicons-clipboard-document" size="sm" color="neutral" variant="ghost" :disabled="selectedCount === 0" @click="copyPrepListToClipboard" />
        <UButton icon="i-heroicons-document-arrow-down" size="sm" color="neutral" variant="ghost" :disabled="selectedCount === 0" @click="exportPdf" />
        <UButton icon="i-heroicons-printer" size="sm" color="neutral" variant="ghost" :disabled="selectedCount === 0" @click="printPrepList" />
      </div>
    </div>
  </UMain>

  <!-- Order List View -->
  <UMain v-else-if="currentView === 'order-list'" class="min-h-screen bg-muted pb-20">
    <!-- Header -->
    <header class="sticky top-0 z-30 bg-elevated border-b border-default">
      <div class="flex items-center h-14 px-4">
        <button class="p-2 -ml-2 hover:bg-accented rounded-lg transition-colors" @click="goToMenu">
          <UIcon name="i-heroicons-arrow-left" class="w-5 h-5 text-default" />
        </button>
        <h1 class="flex-1 text-center font-semibold text-highlighted">Order List</h1>
        <div class="w-9"></div>
      </div>

      <!-- Tabs -->
      <nav class="flex border-t border-default">
        <button class="nav-tab flex-1" @click="goToPrepList">
          <span class="flex items-center justify-center gap-2">
            <UIcon name="i-heroicons-clipboard-document-check" class="w-4 h-4" />
            Prep
            <span class="text-xs bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded-full">{{ selectedCount }}</span>
          </span>
        </button>
        <button class="nav-tab nav-tab-active flex-1">
          <span class="flex items-center justify-center gap-2">
            <UIcon name="i-heroicons-shopping-cart" class="w-4 h-4" />
            Order
            <span class="text-xs bg-amber-500/10 text-amber-600 px-2 py-0.5 rounded-full font-medium">{{ displayOrderItems.length }}</span>
          </span>
        </button>
        <button class="nav-tab flex-1" @click="goToRecipes">
          <span class="flex items-center justify-center gap-2">
            <UIcon name="i-heroicons-book-open" class="w-4 h-4" />
            Recipes
          </span>
        </button>
      </nav>

      <!-- Action Bar -->
      <div class="flex items-center gap-2 px-4 py-2 bg-muted">
        <UButton
          v-if="displayOrderItems.length > 0"
          icon="i-heroicons-printer"
          size="sm"
          color="neutral"
          variant="ghost"
          @click="printOrderList"
        >
          Print
        </UButton>
        <UButton
          v-if="displayOrderItems.length > 0"
          icon="i-heroicons-x-circle"
          size="sm"
          color="neutral"
          variant="ghost"
          @click="clearOrderList"
        >
          Clear
        </UButton>
      </div>
    </header>

    <!-- Content -->
    <div class="p-4 space-y-4">
      <!-- Add Item -->
      <div class="relative">
        <div class="flex gap-2">
          <div class="relative flex-1">
            <UInput
              v-model="orderItemText"
              placeholder="Add item to order..."
              size="lg"
              icon="i-heroicons-plus"
              @focus="showOrderSuggestions = true"
              @blur="hideOrderSuggestionsDelayed"
              @keyup.enter="addOrderItem()"
            />
            <!-- Suggestions -->
            <div
              v-if="showOrderSuggestions && filteredOrderSuggestions.length > 0"
              class="absolute z-20 w-full mt-1 bg-elevated border border-default rounded-lg shadow-lg overflow-hidden"
            >
              <button
                v-for="suggestion in filteredOrderSuggestions"
                :key="`${suggestion.source}-${suggestion.name}`"
                class="w-full px-4 py-3 text-left text-sm hover:bg-accented transition-colors flex justify-between items-center"
                @mousedown.prevent="addOrderItem(suggestion.name)"
              >
                <span class="text-highlighted">{{ suggestion.name }}</span>
                <span class="text-xs text-dimmed">{{ suggestion.source }}</span>
              </button>
            </div>
          </div>
          <UButton icon="i-heroicons-plus" color="warning" size="lg" :disabled="!orderItemText.trim()" @click="addOrderItem()">
            Add
          </UButton>
        </div>
      </div>

      <!-- Order Items -->
      <div class="space-y-2">
        <div
          v-for="(item, index) in displayOrderItems"
          :key="item"
          class="flex items-center gap-3 px-4 py-3 rounded-xl bg-elevated border border-default"
          :class="{ 'border-amber-500/30': isLinkedItem(item) }"
        >
          <span class="w-6 h-6 rounded-full bg-amber-500/10 text-amber-600 text-xs font-medium flex items-center justify-center">
            {{ index + 1 }}
          </span>
          <span class="flex-1 text-highlighted">{{ item }}</span>
          <template v-if="isLinkedItem(item)">
            <span class="text-xs text-amber-600 font-medium flex items-center gap-1">
              <UIcon name="i-heroicons-link" class="w-3 h-3" />
              LINKED
            </span>
          </template>
          <template v-else>
            <button class="p-1.5 hover:bg-accented rounded-lg" @click="handleOrderItemClick(item)">
              <UIcon name="i-heroicons-x-mark" class="w-4 h-4 text-muted" />
            </button>
          </template>
        </div>

        <!-- Empty State -->
        <div v-if="displayOrderItems.length === 0" class="empty-state py-12">
          <UIcon name="i-heroicons-shopping-cart" class="w-12 h-12 mx-auto mb-4 opacity-30" />
          <p>No items to order</p>
          <p class="text-sm mt-1">Add items or link from prep list</p>
        </div>
      </div>
    </div>
  </UMain>

  <!-- Recipes View -->
  <UMain v-else-if="currentView === 'recipes'" class="min-h-screen bg-muted pb-20">
    <!-- Header -->
    <header class="sticky top-0 z-30 bg-elevated border-b border-default">
      <div class="flex items-center h-14 px-4">
        <button class="p-2 -ml-2 hover:bg-accented rounded-lg transition-colors" @click="goToMenu">
          <UIcon name="i-heroicons-arrow-left" class="w-5 h-5 text-default" />
        </button>
        <h1 class="flex-1 text-center font-semibold text-highlighted">Recipes</h1>
        <div class="w-9"></div>
      </div>

      <!-- Tabs -->
      <nav class="flex border-t border-default">
        <button class="nav-tab flex-1" @click="goToPrepList">
          <span class="flex items-center justify-center gap-2">
            <UIcon name="i-heroicons-clipboard-document-check" class="w-4 h-4" />
            Prep
            <span class="text-xs bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded-full">{{ selectedCount }}</span>
          </span>
        </button>
        <button class="nav-tab flex-1" @click="goToOrderList">
          <span class="flex items-center justify-center gap-2">
            <UIcon name="i-heroicons-shopping-cart" class="w-4 h-4" />
            Order
            <span class="text-xs bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded-full">{{ displayOrderItems.length }}</span>
          </span>
        </button>
        <button class="nav-tab nav-tab-active flex-1">
          <span class="flex items-center justify-center gap-2">
            <UIcon name="i-heroicons-book-open" class="w-4 h-4" />
            Recipes
            <span class="text-xs bg-teal-500/10 text-teal-600 px-2 py-0.5 rounded-full font-medium">{{ recipeCategories.length }}</span>
          </span>
        </button>
      </nav>

      <!-- Action Bar -->
      <div class="flex items-center gap-2 px-4 py-2 bg-muted">
        <template v-if="recipesEditMode">
          <UButton icon="i-heroicons-check" size="sm" color="primary" :loading="savingRecipes" @click="exitRecipesEditMode">
            Done
          </UButton>
        </template>
        <template v-else>
          <UButton icon="i-heroicons-plus" size="sm" color="primary" @click="openCreateRecipeModal">
            New Recipe
          </UButton>
          <div class="flex-1"></div>
          <UButton icon="i-heroicons-pencil-square" size="sm" color="neutral" variant="ghost" @click="recipesEditMode = true">
            Edit
          </UButton>
        </template>
      </div>
    </header>

    <!-- Content -->
    <div class="p-4 space-y-4">
      <template v-for="(category, categoryIndex) in recipeCategories" :key="category.id">
        <div class="space-y-2">
          <!-- Category Header -->
          <div class="flex items-center gap-2 px-2">
            <UIcon v-if="category.icon" :name="category.icon" class="w-5 h-5 text-teal-600" />
            <h3 class="font-semibold text-highlighted">{{ category.name }}</h3>
            <span class="text-xs text-muted">({{ category.recipes.length }})</span>
            <template v-if="recipesEditMode">
              <div class="flex-1"></div>
              <button class="p-1 hover:bg-accented rounded" @click="openEditCategory(categoryIndex)">
                <UIcon name="i-heroicons-pencil" class="w-4 h-4 text-muted" />
              </button>
              <button class="p-1 hover:bg-accented rounded" @click="deleteCategory(categoryIndex)">
                <UIcon name="i-heroicons-trash" class="w-4 h-4 text-muted" />
              </button>
            </template>
          </div>

          <!-- Recipes in Category -->
          <div class="space-y-2">
            <div
              v-for="(recipe, recipeIndex) in category.recipes"
              :key="recipe.id"
              class="rounded-xl bg-elevated border border-default overflow-hidden"
            >
              <!-- Recipe Header -->
              <button
                class="w-full px-4 py-3 flex items-center gap-3 hover:bg-accented transition-colors"
                @click="toggleRecipeExpand(recipe.id)"
              >
                <template v-if="recipesEditMode">
                  <div class="flex flex-col -my-1" @click.stop>
                    <button
                      class="p-0.5 hover:bg-accented rounded disabled:opacity-30"
                      :disabled="recipeIndex === 0"
                      @click="moveRecipeUp(categoryIndex, recipeIndex)"
                    >
                      <UIcon name="i-heroicons-chevron-up" class="w-4 h-4" />
                    </button>
                    <button
                      class="p-0.5 hover:bg-accented rounded disabled:opacity-30"
                      :disabled="recipeIndex === category.recipes.length - 1"
                      @click="moveRecipeDown(categoryIndex, recipeIndex)"
                    >
                      <UIcon name="i-heroicons-chevron-down" class="w-4 h-4" />
                    </button>
                  </div>
                </template>
                <span class="flex-1 text-left font-medium text-highlighted">{{ recipe.name }}</span>
                <template v-if="recipesEditMode">
                  <button class="p-1.5 hover:bg-accented rounded-lg" @click.stop="openEditRecipe(categoryIndex, recipeIndex)">
                    <UIcon name="i-heroicons-pencil" class="w-4 h-4 text-muted" />
                  </button>
                  <button class="p-1.5 hover:bg-accented rounded-lg" @click.stop="deleteRecipe(categoryIndex, recipeIndex)">
                    <UIcon name="i-heroicons-trash" class="w-4 h-4 text-muted" />
                  </button>
                </template>
                <template v-else>
                  <button class="p-1.5 hover:bg-accented rounded-lg" @click.stop="printRecipe(recipe)">
                    <UIcon name="i-heroicons-printer" class="w-4 h-4 text-muted" />
                  </button>
                </template>
                <UIcon
                  :name="expandedRecipeId === recipe.id ? 'i-heroicons-chevron-up' : 'i-heroicons-chevron-down'"
                  class="w-5 h-5 text-muted"
                />
              </button>

              <!-- Expanded Recipe Content -->
              <div v-if="expandedRecipeId === recipe.id" class="border-t border-default">
                <!-- Quick Actions -->
                <div class="px-4 py-2 bg-muted flex items-center gap-2 flex-wrap">
                  <UButton
                    size="xs"
                    :color="isWholeRecipeSelected(recipe) ? 'success' : 'neutral'"
                    :variant="isWholeRecipeSelected(recipe) ? 'solid' : 'outline'"
                    @click="toggleWholeRecipe(recipe)"
                  >
                    {{ isWholeRecipeSelected(recipe) ? 'Deselect All' : 'Select All' }}
                  </UButton>
                  <UButton
                    size="xs"
                    :color="areAllIngredientsSelected(recipe) ? 'warning' : 'neutral'"
                    variant="outline"
                    @click="toggleAllIngredients(recipe)"
                  >
                    {{ areAllIngredientsSelected(recipe) ? 'Clear Order' : 'Add to Order' }}
                  </UButton>
                  <UButton
                    size="xs"
                    :color="areAllStepsSelected(recipe) ? 'primary' : 'neutral'"
                    variant="outline"
                    @click="toggleAllSteps(recipe)"
                  >
                    {{ areAllStepsSelected(recipe) ? 'Clear Prep' : 'Add to Prep' }}
                  </UButton>
                </div>

                <!-- Ingredients -->
                <div class="px-4 py-3 border-t border-default">
                  <h4 class="text-sm font-semibold text-muted uppercase tracking-wide mb-2">Ingredients</h4>
                  <div class="space-y-1">
                    <button
                      v-for="ingredient in recipe.ingredients"
                      :key="ingredient"
                      class="w-full text-left px-3 py-2 rounded-lg text-sm hover:bg-accented transition-colors flex items-center gap-2"
                      :class="{ 'bg-amber-500/10': isIngredientInOrder(ingredient) }"
                      @click="toggleIngredientInOrder(ingredient)"
                    >
                      <UIcon
                        :name="isIngredientInOrder(ingredient) ? 'i-heroicons-check-circle' : 'i-heroicons-plus-circle'"
                        class="w-4 h-4"
                        :class="isIngredientInOrder(ingredient) ? 'text-amber-600' : 'text-muted'"
                      />
                      <span :class="isIngredientInOrder(ingredient) ? 'text-amber-700 dark:text-amber-400' : 'text-default'">
                        {{ ingredient }}
                      </span>
                    </button>
                  </div>
                </div>

                <!-- Instructions -->
                <div v-if="recipe.instructions" class="px-4 py-3 border-t border-default">
                  <h4 class="text-sm font-semibold text-muted uppercase tracking-wide mb-2">Instructions</h4>
                  <div class="space-y-1">
                    <button
                      v-for="(step, stepIndex) in getRecipeSteps(recipe.instructions)"
                      :key="stepIndex"
                      class="w-full text-left px-3 py-2 rounded-lg text-sm hover:bg-accented transition-colors flex items-start gap-2"
                      :class="{ 'bg-green-500/10': isStepInPrep(step) }"
                      @click="toggleStepInPrep(step)"
                    >
                      <span class="w-5 h-5 rounded-full bg-neutral-200 dark:bg-neutral-700 text-xs flex items-center justify-center shrink-0 mt-0.5">
                        {{ stepIndex + 1 }}
                      </span>
                      <span :class="isStepInPrep(step) ? 'text-green-700 dark:text-green-400' : 'text-default'">
                        {{ step }}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Add Recipe to Category -->
          <button
            v-if="recipesEditMode"
            class="w-full p-3 rounded-xl border-2 border-dashed border-default hover:border-teal-500/50 text-muted hover:text-teal-600 transition-colors flex items-center justify-center gap-2 text-sm"
            @click="openAddRecipe(categoryIndex)"
          >
            <UIcon name="i-heroicons-plus" class="w-4 h-4" />
            Add Recipe
          </button>
        </div>
      </template>

      <!-- Add Category -->
      <button
        v-if="recipesEditMode"
        class="w-full p-4 rounded-xl border-2 border-dashed border-default hover:border-teal-500/50 text-muted hover:text-teal-600 transition-colors flex items-center justify-center gap-2"
        @click="openAddCategory"
      >
        <UIcon name="i-heroicons-plus" class="w-5 h-5" />
        Add Category
      </button>
    </div>
  </UMain>

  <!-- Modals -->

  <!-- Drawer Modal -->
  <UModal v-model:open="showDrawerModal">
    <template #content>
      <div class="p-6 space-y-4">
        <h3 class="text-lg font-semibold">{{ editingDrawerIndex === null ? 'Add Drawer' : 'Edit Drawer' }}</h3>
        <UInput v-model="editingValue.name" placeholder="Drawer name" size="lg" autofocus />
        <div class="flex flex-wrap gap-2">
          <button
            v-for="icon in AVAILABLE_ICONS"
            :key="icon"
            class="w-10 h-10 rounded-lg flex items-center justify-center hover:bg-accented transition-colors"
            :class="{ 'bg-primary/10 ring-2 ring-primary': editingValue.icon === icon }"
            @click="editingValue.icon = icon"
          >
            <UIcon :name="icon" class="w-6 h-6" />
          </button>
        </div>
        <div class="flex gap-2 justify-end pt-2">
          <UButton color="neutral" variant="ghost" @click="showDrawerModal = false">Cancel</UButton>
          <UButton color="primary" @click="saveDrawer">Save</UButton>
        </div>
      </div>
    </template>
  </UModal>

  <!-- Item Modal -->
  <UModal v-model:open="showItemModal">
    <template #content>
      <div class="p-6 space-y-4">
        <h3 class="text-lg font-semibold">{{ editingItemIndex === null ? 'Add Items' : 'Edit Item' }}</h3>
        <template v-if="editingItemIndex === null">
          <div v-for="(_, index) in newItemInputs" :key="index" class="flex gap-2">
            <UInput
              v-model="newItemInputs[index]"
              placeholder="Item name"
              size="lg"
              class="flex-1"
              data-new-item-input
              @keydown="handleNewItemKeydown($event, index)"
            />
            <UButton icon="i-heroicons-x-mark" color="neutral" variant="ghost" @click="removeNewItemInput(index)" />
          </div>
          <p class="text-xs text-muted">Press Enter to add another item</p>
        </template>
        <template v-else>
          <UInput v-model="editingValue.name" placeholder="Item name" size="lg" autofocus />
        </template>
        <div class="flex gap-2 justify-end pt-2">
          <UButton color="neutral" variant="ghost" @click="showItemModal = false">Cancel</UButton>
          <UButton color="primary" @click="saveItem">Save</UButton>
        </div>
      </div>
    </template>
  </UModal>

  <!-- Previous Items Modal -->
  <UModal v-model:open="showPreviousItemsModal">
    <template #content>
      <div class="p-6 space-y-4">
        <h3 class="text-lg font-semibold">Previous Items</h3>
        <div class="max-h-80 overflow-y-auto space-y-1">
          <button
            v-for="item in previousItems"
            :key="item"
            class="w-full text-left px-4 py-3 rounded-lg hover:bg-accented transition-colors text-default"
            @click="addCustomItem(item); showPreviousItemsModal = false"
          >
            {{ item }}
          </button>
        </div>
        <div class="flex justify-end">
          <UButton color="neutral" variant="ghost" @click="showPreviousItemsModal = false">Close</UButton>
        </div>
      </div>
    </template>
  </UModal>

  <!-- Recipe Category Modal -->
  <UModal v-model:open="showRecipeCategoryModal">
    <template #content>
      <div class="p-6 space-y-4">
        <h3 class="text-lg font-semibold">{{ editingCategoryIndex === null ? 'Add Category' : 'Edit Category' }}</h3>
        <UInput v-model="editingCategory.name" placeholder="Category name" size="lg" autofocus />
        <div class="flex flex-wrap gap-2">
          <button
            v-for="icon in AVAILABLE_ICONS"
            :key="icon"
            class="w-10 h-10 rounded-lg flex items-center justify-center hover:bg-accented transition-colors"
            :class="{ 'bg-primary/10 ring-2 ring-primary': editingCategory.icon === icon }"
            @click="editingCategory.icon = icon"
          >
            <UIcon :name="icon" class="w-6 h-6" />
          </button>
        </div>
        <div class="flex gap-2 justify-end pt-2">
          <UButton color="neutral" variant="ghost" @click="showRecipeCategoryModal = false">Cancel</UButton>
          <UButton color="primary" @click="saveCategory">Save</UButton>
        </div>
      </div>
    </template>
  </UModal>

  <!-- Recipe Edit Modal -->
  <UModal v-model:open="showRecipeModal">
    <template #content>
      <div class="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
        <h3 class="text-lg font-semibold">{{ editingRecipeIndex === null ? 'Add Recipe' : 'Edit Recipe' }}</h3>
        <UInput v-model="editingRecipe.name" placeholder="Recipe name" size="lg" autofocus />

        <div class="space-y-2">
          <label class="text-sm font-medium">Ingredients</label>
          <div v-for="(_, index) in editingRecipe.ingredients" :key="index" class="flex gap-2">
            <UInput
              v-model="editingRecipe.ingredients[index]"
              placeholder="Ingredient"
              class="flex-1"
              data-edit-ingredient-input
              @keydown="handleEditIngredientKeydown($event, index)"
            />
            <UButton icon="i-heroicons-x-mark" color="neutral" variant="ghost" size="sm" @click="removeIngredient(index)" />
          </div>
          <UButton icon="i-heroicons-plus" size="sm" variant="ghost" @click="addIngredient">Add Ingredient</UButton>
        </div>

        <div class="space-y-2">
          <label class="text-sm font-medium">Steps</label>
          <div v-for="(_, index) in editingSteps" :key="index" class="flex gap-2">
            <span class="w-6 h-9 flex items-center justify-center text-sm text-muted">{{ index + 1 }}.</span>
            <UInput
              v-model="editingSteps[index]"
              placeholder="Step"
              class="flex-1"
              data-edit-step-input
              @keydown="handleEditStepKeydown($event, index)"
            />
            <UButton icon="i-heroicons-x-mark" color="neutral" variant="ghost" size="sm" @click="removeEditStep(index)" />
          </div>
          <UButton icon="i-heroicons-plus" size="sm" variant="ghost" @click="addEditStep">Add Step</UButton>
        </div>

        <div class="flex gap-2 justify-end pt-2">
          <UButton color="neutral" variant="ghost" @click="showRecipeModal = false">Cancel</UButton>
          <UButton color="primary" @click="saveRecipe">Save</UButton>
        </div>
      </div>
    </template>
  </UModal>

  <!-- Create Recipe Modal -->
  <UModal v-model:open="showCreateRecipeModal">
    <template #content>
      <div class="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
        <h3 class="text-lg font-semibold">New Recipe</h3>

        <!-- Import URL -->
        <div class="space-y-2">
          <label class="text-sm font-medium">Import from URL (optional)</label>
          <div class="flex gap-2">
            <UInput v-model="importUrl" placeholder="https://..." class="flex-1" />
            <UButton :loading="importLoading" @click="importFromUrl">Import</UButton>
          </div>
        </div>

        <UInput v-model="createRecipeName" placeholder="Recipe name" size="lg" />

        <USelect
          v-model="createRecipeCategoryId"
          :items="recipeCategories.map(c => ({ label: c.name, value: c.id }))"
          placeholder="Select category"
        />

        <div class="space-y-2">
          <label class="text-sm font-medium">Ingredients</label>
          <div v-for="(_, index) in createIngredients" :key="index" class="flex gap-2">
            <UInput
              v-model="createIngredients[index]"
              placeholder="Ingredient"
              class="flex-1"
              data-ingredient-input
              @keydown="handleIngredientKeydown($event, index)"
            />
            <UButton icon="i-heroicons-x-mark" color="neutral" variant="ghost" size="sm" @click="removeCreateIngredient(index)" />
          </div>
        </div>

        <div class="space-y-2">
          <label class="text-sm font-medium">Steps</label>
          <div v-for="(_, index) in createSteps" :key="index" class="flex gap-2">
            <span class="w-6 h-9 flex items-center justify-center text-sm text-muted">{{ index + 1 }}.</span>
            <UInput
              v-model="createSteps[index]"
              placeholder="Step"
              class="flex-1"
              data-step-input
              @keydown="handleStepKeydown($event, index)"
            />
            <UButton icon="i-heroicons-x-mark" color="neutral" variant="ghost" size="sm" @click="removeCreateStep(index)" />
          </div>
        </div>

        <p v-if="createError" class="text-sm text-error">{{ createError }}</p>

        <div class="flex gap-2 justify-end pt-2">
          <UButton color="neutral" variant="ghost" @click="showCreateRecipeModal = false">Cancel</UButton>
          <UButton color="primary" @click="saveCreatedRecipe">Create</UButton>
        </div>
      </div>
    </template>
  </UModal>

  <!-- Step Comment Modal -->
  <UModal v-model:open="showStepCommentModal">
    <template #content>
      <div class="p-6 space-y-4">
        <h3 class="text-lg font-semibold">Step Comment</h3>
        <p class="text-sm text-muted">{{ editingStepComment.stepText }}</p>
        <UTextarea v-model="editingStepComment.comment" placeholder="Add a comment..." rows="3" />
        <div class="flex gap-2 justify-end pt-2">
          <UButton color="neutral" variant="ghost" @click="showStepCommentModal = false">Cancel</UButton>
          <UButton color="primary" @click="saveStepComment">Save</UButton>
        </div>
      </div>
    </template>
  </UModal>
</template>
