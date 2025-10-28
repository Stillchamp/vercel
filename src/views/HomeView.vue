<script setup>
import { ref, computed, onMounted, onUnmounted, onActivated } from 'vue'
import { getBeneficiaries } from '@/services/beneficiaries'

import DashboardMetricCard from '@/components/dashboard/DashboardMetricCard.vue'
import TrendPill from '@/components/dashboard/TrendPill.vue'
import BarChart from '@/components/dashboard/BarChart.vue'
import DonutChart from '@/components/dashboard/DonutChart.vue'

// Load beneficiaries (raw DB rows; snake_case keys)
const beneficiaries = ref([])

async function loadBeneficiaries() {
  try {
    const data = await getBeneficiaries({ noCache: true })
    beneficiaries.value = Array.isArray(data) ? data : []
  } catch (e) {
    console.error('Failed to load beneficiaries', e)
  }
}
onMounted(loadBeneficiaries)
onActivated(loadBeneficiaries) // if view is kept-alive

function onBeneficiariesChanged() {
  loadBeneficiaries()
}
onMounted(() => window.addEventListener('beneficiaries:changed', onBeneficiariesChanged))
onUnmounted(() => window.removeEventListener('beneficiaries:changed', onBeneficiariesChanged))

// Year filter from dropdown
const tabItems = [
  { id: 'beneficiary-demography', label: 'Beneficiary Demography' },
  { id: 'funding-overview', label: 'Funding Overview' },
  { id: 'academic-performance', label: 'Academic Performance' },
]

const viewOptions = [
  { value: 'all-year', label: 'All Year' },
  { value: '2023', label: '2023' },
  { value: '2024', label: '2024' },
  { value: '2025', label: '2025' },
]

const activeTab = ref(tabItems[0].id)
const selectedView = ref(viewOptions[0].value)

const selectedYear = computed(() =>
  selectedView.value !== 'all-year' ? parseInt(String(selectedView.value), 10) : null
)

// Normalize LGA values
function normalizeLga(v) {
  let s = String(v ?? '').trim()
  if (!s) return null
  s = s.replace(/\s+/g, ' ').replace(/\s*-\s*/g, '-').replace(/\s*\/\s*/g, '/')
  // Title-case basic words
  s = s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
  return s
}

// helper to coerce money/nums
const toNumber = (v) => {
  if (v === null || v === undefined || v === '') return 0
  const n = Number(String(v).replace(/[^\d.-]/g, ''))
  return Number.isFinite(n) ? n : 0
}

// Normalize API rows (add scholarship_amount and current_year)
const uiBeneficiaries = computed(() =>
  (beneficiaries.value || []).map(b => ({
    status: String(b.status ?? '').trim(),
    category: b.category ?? b.current_category ?? b.entry_category ?? '',
    entry_category: b.entry_category ?? b.entryCategory ?? '',        // <- add
    current_category: b.current_category ?? b.currentCategory ?? '',  // <- add
    gender: String(b.gender ?? '').trim(), // trim here
    award_type: b.award_type ?? b.awardType ?? '',
    lga: normalizeLga(b.lga ?? b.LGA ?? b.local_government_area ?? b['l.g.a'] ?? ''),
    application_year: Number(b.application_year ?? b.applicationYear ?? '') || null,
    current_year: Number(b.current_year ?? b.currentYear ?? '') || null,
    scholarship_amount: toNumber(b.scholarship_amount ?? b.scholarshipAmount ?? 0),
  }))
)

// Use normalized rows for year filtering
const filteredBeneficiaries = computed(() => {
  const yr = selectedYear.value
  if (!yr) return uiBeneficiaries.value
  return uiBeneficiaries.value.filter(b => b.application_year === yr)
})

// Force Chart.js components to remount when data/view changes
const chartsKey = computed(() =>
  `${selectedView.value}-${filteredBeneficiaries.value.length}-${JSON.stringify([
    categoryChartData.value.labels,
    genderChartData.value.labels,
    lgaChartData.value.labels,
    awardChartData.value.labels,
  ])}`
)

// Helpers to normalize values
const norm = {
  category(v) {
    const s = String(v || '').toLowerCase()
    if (s.includes('primary')) return 'Primary'
    if (s.includes('secondary')) return 'Secondary'
    if (s.includes('technical')) return 'Technical'
    if (s.includes('tertiary')) return 'Tertiary'
    return 'Other'
  },
  gender(v) {
    const s = String(v || '').trim().toLowerCase() // trim before matching
    if (s.startsWith('m')) return 'Male'
    if (s.startsWith('f')) return 'Female'
    return 'Unknown'
  },
  award(v) {
    const s = String(v || '').toLowerCase()
    if (s.includes('merit')) return 'Merit-Based'
    if (s.includes('need') || s.includes('indigent')) return 'Indigent/Need-Based'
    return 'Unknown'
  },
}

// Derive counts
const totalCount = computed(() => beneficiaries.value.length)
const activeCount = computed(() =>
  beneficiaries.value.filter(b => String(b.status || '').toLowerCase() === 'active').length
)
const graduatedCount = computed(() => {
  const s = (v) => String(v || '').toLowerCase()
  return beneficiaries.value.filter(b => s(b.status) === 'graduated' || s(b.status).includes('graduat')).length
})

// Years funded rule:
// - Active: (current_year - application_year + 1)
// - Graduated: (current_year - application_year)
// - Clamp to >= 0
function yearsFunded(app, cur, status) {
  if (!app || !cur) return 0
  let diff = cur - app
  const s = String(status || '').toLowerCase()
  if (s === 'active') diff += 1
  return Math.max(0, diff)
}

// Add if not already defined
const totalFor = (b) => {
  const yrs = yearsFunded(b.application_year, b.current_year, b.status)
  return (b.scholarship_amount || 0) * yrs
}

// Total funding across all beneficiaries
const totalFundingAll = computed(() =>
  uiBeneficiaries.value.reduce((sum, b) => {
    const yrs = yearsFunded(b.application_year, b.current_year, b.status)
    return sum + (b.scholarship_amount * yrs)
  }, 0)
)

const formatNaira = (v) =>
  new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(v)

// REPLACE metricCards total-funding value
const metricCards = computed(() => ([
  {
    id: 'total-beneficiaries',
    label: 'Total Beneficiaries',
    value: String(totalCount.value),
    icon: 'beneficiaries',
  },
  {
    id: 'total-funding',
    label: 'Total Funding',
    value: formatNaira(totalFundingAll.value), // dynamic
    icon: 'funding',
    // trendValue: '30%', // optional: remove if not needed
  },
  {
    id: 'active-beneficiaries',
    label: 'Active Beneficiaries',
    value: String(activeCount.value),
    icon: 'active',
  },
  {
    id: 'graduated-beneficiaries',
    label: 'Graduated Beneficiaries',
    value: String(graduatedCount.value),
    icon: 'graduated',
  },
]))

// Beneficiary by Categories (Primary, Secondary, Technical, Tertiary)
const categoryChartData = computed(() => {
  const order = ['Primary', 'Secondary', 'Technical', 'Tertiary']
  const counts = { Primary: 0, Secondary: 0, Technical: 0, Tertiary: 0 }
  for (const b of filteredBeneficiaries.value) {
    const c = norm.category(b.category)
    if (counts[c] !== undefined) counts[c]++
  }
  return {
    labels: order,
    datasets: [
      { label: 'Beneficiaries', data: order.map(k => counts[k]), backgroundColor: '#4A90E2', borderRadius: 4 },
    ],
  }
})

// Gender Distribution
const genderCounts = computed(() => {
  const c = { Male: 0, Female: 0 }
  for (const b of filteredBeneficiaries.value) {
    const g = norm.gender(b.gender)
    if (g === 'Male') c.Male++
    else if (g === 'Female') c.Female++
  }
  return c
})
const genderTotal = computed(() => genderCounts.value.Male + genderCounts.value.Female)
const genderPercentages = computed(() => {
  const total = genderTotal.value || 1
  return {
    male: Math.round((genderCounts.value.Male / total) * 100),
    female: Math.round((genderCounts.value.Female / total) * 100),
  }
})
const genderChartData = computed(() => ({
  labels: ['Male', 'Female'],
  datasets: [
    { data: [genderCounts.value.Male, genderCounts.value.Female], backgroundColor: ['#FF6B6B', '#34D399'] },
  ],
}))

// Top 5 L.G.A’s Beneficiaries (exclude empty/unknown)
const lgaChartData = computed(() => {
  const map = new Map()
  for (const b of filteredBeneficiaries.value) {
    if (!b.lga) continue // skip empty
    map.set(b.lga, (map.get(b.lga) || 0) + 1)
  }
  const top = [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)

  // fallback to empty dataset if nothing valid
  return {
    labels: top.map(([l]) => l),
    datasets: [
      {
        label: 'Beneficiaries',
        data: top.map(([, v]) => v),
        backgroundColor: '#4A90E2',
        borderRadius: 6,
      },
    ],
  }
})

// Award Type (Merit-Based, Indigent/Need-Based)
const awardCounts = computed(() => {
  const c = { 'Merit-Based': 0, 'Indigent/Need-Based': 0 }
  for (const b of filteredBeneficiaries.value) {
    const a = norm.award(b.award_type)
    if (a in c) c[a]++
  }
  return c
})
const awardTotal = computed(() => awardCounts.value['Merit-Based'] + awardCounts.value['Indigent/Need-Based'])
const awardPercentages = computed(() => {
  const total = awardTotal.value || 1
  return {
    merit: Math.round((awardCounts.value['Merit-Based'] / total) * 100),
    need: Math.round((awardCounts.value['Indigent/Need-Based'] / total) * 100),
  }
})
const awardChartData = computed(() => ({
  labels: ['Merit-Based', 'Indigent/Need-Based'],
  datasets: [
    { data: [awardCounts.value['Merit-Based'], awardCounts.value['Indigent/Need-Based']], backgroundColor: ['#1D4ED8', '#34D399'] },
  ],
}))

const fundingTrendChartData = computed(() => {
  const map = new Map()
  for (const b of filteredBeneficiaries.value) { // was uiBeneficiaries.value
    if (!b.application_year) continue
    const sum = (map.get(b.application_year) || 0) + totalFor(b)
    map.set(b.application_year, sum)
  }
  const labels = Array.from(map.keys()).sort((a, b) => a - b).map(String)
  const data = labels.map(l => map.get(Number(l)) || 0)
  return {
    labels,
    datasets: [
      {
        label: 'Funding (NGN)',
        data,
        borderColor: '#1D4ED8',
        backgroundColor: 'rgba(29, 78, 216, 0.15)',
        fill: true,
        tension: 0.3,
      },
    ],
  }
})

const categoryOrder = ['Primary', 'Secondary', 'Technical', 'Tertiary']

const fundingByCategoryChartData = computed(() => {
  const entrySums = Object.fromEntries(categoryOrder.map(k => [k, 0]))
  const currentSums = Object.fromEntries(categoryOrder.map(k => [k, 0]))
  for (const b of uiBeneficiaries.value) {
    const amt = totalFor(b)
    const entry = norm.category(b.entry_category || b.category)
    const curr = norm.category(b.current_category || b.category)
    if (entry in entrySums) entrySums[entry] += amt
    if (curr in currentSums) currentSums[curr] += amt
  }
  return {
    labels: categoryOrder,
    datasets: [
      { label: 'Entry Category', data: categoryOrder.map(k => entrySums[k]), backgroundColor: '#93C5FD', borderRadius: 6 },
      { label: 'Current Category', data: categoryOrder.map(k => currentSums[k]), backgroundColor: '#1D4ED8', borderRadius: 6 },
    ],
  }
})

const fundingCategoryChartData = {
  labels: ['Tertiary', 'Secondary', 'Primary', 'Technical Colleges'],
  datasets: [
    {
      data: [41, 37, 21, 11],
      backgroundColor: ['#1D4ED8', '#FF6B6B', '#34D399', '#475569'],
    },
  ],
}

const fundingCategoryBreakdown = [
  { label: 'Tertiary', value: '41%', color: '#1D4ED8' },
  { label: 'Secondary', value: '37%', color: '#FF6B6B' },
  { label: 'Primary', value: '21%', color: '#34D399' },
  { label: 'Technical Colleges', value: '11%', color: '#475569' },
]

const primarySecondaryPerformanceChartData = {
  labels: ['2023', '2024'],
  datasets: [
    {
      label: 'Primary',
      data: [58, 64],
      backgroundColor: '#3B82F6',
      borderRadius: 6,
    },
    {
      label: 'Secondary',
      data: [72, 80],
      backgroundColor: '#10B981',
      borderRadius: 6,
    },
  ],
}

const primarySecondaryPerformanceOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      position: 'bottom',
      labels: {
        color: '#334155',
        font: { family: 'Inter', size: 12 },
        usePointStyle: true,
      },
    },
  },
  layout: {
    padding: { top: 16, right: 12, bottom: 12, left: 12 },
  },
  scales: {
    x: {
      grid: { display: false },
      ticks: {
        color: '#334155',
        font: { family: 'Inter', size: 12 },
      },
      border: { display: false },
    },
    y: {
      beginAtZero: true,
      max: 100,
      grid: {
        color: '#E2E8F0',
        drawBorder: false,
        drawTicks: false,
      },
      ticks: {
        color: '#94A3B8',
        font: { family: 'Inter', size: 12 },
        padding: 8,
        stepSize: 20,
      },
    },
  },
}

const tertiaryPerformanceChartData = {
  labels: ['2023', '2024'],
  datasets: [
    {
      label: 'Average GPA',
      data: [3, 4.2],
      backgroundColor: '#1D4ED8',
      borderRadius: 6,
    },
  ],
}

const tertiaryPerformanceOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
  },
  layout: {
    padding: { top: 16, right: 12, bottom: 12, left: 12 },
  },
  scales: {
    x: {
      grid: { display: false },
      ticks: {
        color: '#334155',
        font: { family: 'Inter', size: 12 },
      },
      border: { display: false },
    },
    y: {
      beginAtZero: true,
      max: 5,
      grid: {
        color: '#E2E8F0',
        drawBorder: false,
        drawTicks: false,
      },
      ticks: {
        color: '#94A3B8',
        font: { family: 'Inter', size: 12 },
        padding: 8,
        stepSize: 1,
      },
    },
  },
}

const primarySecondaryPerformanceDistributionChartData = {
  labels: ['Excellent (< 70%)', 'Average (50 - 70%)', 'Need Support (> 50%)'],
  datasets: [
    {
      data: [45, 40, 15],
      backgroundColor: ['#34D399', '#FACC15', '#F87171'],
    },
  ],
}

const primarySecondaryPerformanceDistributionLegend = [
  { label: 'Excellent (< 70%)', value: '45%', color: '#34D399' },
  { label: 'Average (50 - 70%)', value: '40%', color: '#FACC15' },
  { label: 'Need Support (> 50%)', value: '15%', color: '#F87171' },
]

const tertiaryPerformanceDistributionChartData = {
  labels: ['Excellent (< 4.5)', 'Average (3.5 - 4.4)', 'Need Support (> 3.5)'],
  datasets: [
    {
      data: [35, 57, 8],
      backgroundColor: ['#1D4ED8', '#F87171', '#34D399'],
    },
  ],
}

const tertiaryPerformanceDistributionLegend = [
  { label: 'Excellent (< 4.5)', value: '35%', color: '#1D4ED8' },
  { label: 'Average (3.5 - 4.4)', value: '57%', color: '#F87171' },
  { label: 'Need Support (> 3.5)', value: '8%', color: '#34D399' },
]

const nairaFormatter = new Intl.NumberFormat('en-NG', { maximumFractionDigits: 0 })

const fundingBarOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
  },
  layout: {
    padding: { top: 16, right: 12, bottom: 12, left: 12 },
  },
  scales: {
    x: {
      grid: { display: false },
      ticks: {
        color: '#334155',
        font: { family: 'Inter', size: 12 },
      },
      border: { display: false },
    },
    y: {
      beginAtZero: true,
      max: 125000000,
      grid: {
        color: '#E2E8F0',
        drawBorder: false,
        drawTicks: false,
      },
      ticks: {
        color: '#94A3B8',
        font: { family: 'Inter', size: 12 },
        padding: 8,
        stepSize: 25000000,
        callback: (value) => nairaFormatter.format(value),
      },
    },
  },
}

const barOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
  },
  layout: {
    padding: { top: 16, right: 12, bottom: 12, left: 12 },
  },
  scales: {
    x: {
      grid: { display: false },
      ticks: {
        color: '#334155',
        font: { family: 'Inter', size: 12 },
      },
      border: { display: false },
    },
    y: {
      beginAtZero: true,
      max: 400,
      grace: 30,
      grid: {
        color: '#E2E8F0',
        drawBorder: false,
        drawTicks: false,
      },
      ticks: {
        color: '#94A3B8',
        font: { family: 'Inter', size: 12 },
        padding: 8,
        stepSize: 100,
      },
    },
  },
}

const horizontalBarOptions = {
  indexAxis: 'y',
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
  },
  layout: {
    padding: { top: 16, right: 12, bottom: 12, left: 12 },
  },
  scales: {
    x: {
      beginAtZero: true,
      grid: {
        color: '#E2E8F0',
        drawBorder: false,
        drawTicks: false,
      },
      ticks: {
        color: '#94A3B8',
        font: { family: 'Inter', size: 12 },
        padding: 8,
      },
    },
    y: {
      grid: { display: false },
      ticks: {
        color: '#334155',
        font: { family: 'Inter', size: 12 },
      },
      border: { display: false },
    },
  },
}

const donutOptions = {
  responsive: true,
  maintainAspectRatio: false,
  cutout: '60%',
  plugins: {
    legend: { display: false },
    tooltip: {
      backgroundColor: '#0F172A',
      padding: 12,
      titleColor: '#E2E8F0',
      bodyColor: '#CBD5F5',
    },
  },
}
</script>

<template>
  <div class="space-y-10 bg-[#d9e8f5] p-8" style="min-height: 87vh; overflow: auto">
    <section class="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
      <DashboardMetricCard
        v-for="metric in metricCards"
        :key="metric.id"
        :label="metric.label"
        :value="metric.value"
      >
        <template #icon>
          <div
            class="flex h-10 w-10 items-center justify-center rounded-full bg-[#ffe4e1] text-[#ff6b6b]"
          >
            <svg
              v-if="metric.icon === 'beneficiaries' || metric.icon === 'active'"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="currentColor"
              class="h-6 w-6"
            >
              <path
                d="M12 12a5 5 0 1 0-5-5 5.006 5.006 0 0 0 5 5m-3.6 1.5a6.893 6.893 0 0 0-6.4 6.45.3.3 0 0 0 .3.3h19.4a.3.3 0 0 0 .3-.3 6.893 6.893 0 0 0-6.4-6.45"
              />
            </svg>
            <svg
              v-else-if="metric.icon === 'funding'"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="currentColor"
              class="h-6 w-6"
            >
              <path
                d="M12 2a10 10 0 1 0 10 10A10.011 10.011 0 0 0 12 2m1 15.93V19a1 1 0 0 1-2 0v-1h-1a1 1 0 0 1 0-2h1v-2h-1a1 1 0 0 1 0-2h1V9H9a1 1 0 0 1 0-2h1V5a1 1 0 0 1 2 0v2h1a1 1 0 0 1 0 2h-1v2h1a1 1 0 0 1 0 2h-1v2h1a1 1 0 0 1 0 2Z"
              />
            </svg>
            <svg
              v-else
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="currentColor"
              class="h-6 w-6"
            >
              <path
                d="M12 2a10 10 0 0 0-7.9 16.1l-1.9 3.3a1 1 0 0 0 1.4 1.4l3.3-1.9A10 10 0 1 0 12 2m0 18a8 8 0 0 1-4.2-1.2 1 1 0 0 0-1.1.1l-1.4.8.8-1.4a1 1 0 0 0 .1-1.1A8 8 0 1 1 12 20"
              />
            </svg>
          </div>
        </template>

        <template v-if="metric.trendValue" #trend>
          <TrendPill :value="metric.trendValue" />
        </template>
      </DashboardMetricCard>
    </section>

    <nav
      class="mx-auto flex w-full max-w-[960px] items-center gap-4 rounded-[36px] bg-white/80 p-3 shadow-card backdrop-blur-sm"
    >
      <button
        v-for="tab in tabItems"
        :key="tab.id"
        type="button"
        class="flex-1 rounded-[28px] px-10 py-3 text-[15px] font-semibold transition"
        :class="[
          activeTab === tab.id
            ? 'bg-white text-slate-900 shadow-[0_14px_28px_-16px_rgba(15,23,42,0.55)]'
            : 'text-slate-400 hover:text-slate-600',
        ]"
        @click="activeTab = tab.id"
      >
        {{ tab.label }}
      </button>
    </nav>

    <section v-if="activeTab === 'beneficiary-demography'" class="grid gap-6 xl:grid-cols-2">
      <div class="flex justify-start xl:col-span-2">
        <label
          class="inline-flex items-center gap-3 rounded-2xl bg-[#bdd3e5] px-4 py-3 text-base font-semibold text-slate-900 shadow-card"
        >
          View by :
          <div class="relative">
            <select
              v-model="selectedView"
              class="appearance-none rounded-lg border border-slate-300 bg-white px-4 py-2 pr-10 text-sm font-medium text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-sky-200"
            >
              <option v-for="option in viewOptions" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
            <span
              class="pointer-events-none absolute inset-y-0 right-3 flex items-center text-slate-400"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                class="h-4 w-4"
              >
                <path
                  stroke="currentColor"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="1.5"
                  d="M6 9l6 6 6-6"
                />
              </svg>
            </span>
          </div>
        </label>
      </div>
      <div class="rounded-3xl bg-white p-6 shadow-card">
        <h2 class="mb-6 text-xl font-semibold text-slate-800">Beneficiary by Categories</h2>
        <div class="h-[320px]">
          <BarChart :key="`cat-${chartsKey}`" :chartData="categoryChartData" :chartOptions="barOptions" />
        </div>
      </div>
      <div class="rounded-3xl bg-white p-6 shadow-card">
        <h2 class="mb-6 text-xl font-semibold text-slate-800">Gender Distribution</h2>
        <div class="flex flex-col items-center gap-6">
          <div class="flex items-center justify-center">
            <div class="h-[220px] w-[220px] sm:h-[240px] sm:w-[240px]">
              <DonutChart :key="`gender-${chartsKey}`" :chartData="genderChartData" :chartOptions="donutOptions" />
            </div>
          </div>
          <div class="w-full max-w-[320px] space-y-4">
            <div class="flex items-center gap-3">
              <span class="inline-block h-4 w-4 rounded-full bg-[#FF6B6B]"></span>
              <span class="font-medium text-slate-700">Male</span>
              <span class="ml-auto font-semibold text-slate-900">{{ genderPercentages.male }}%</span>
            </div>
            <div class="flex items-center gap-3">
              <span class="inline-block h-4 w-4 rounded-full bg-[#34D399]"></span>
              <span class="font-medium text-slate-700">Female</span>
              <span class="ml-auto font-semibold text-slate-900">{{ genderPercentages.female }}%</span>
            </div>
          </div>
        </div>
      </div>
      <div class="rounded-3xl bg-white p-6 shadow-card">
        <h2 class="mb-6 text-xl font-semibold text-slate-800">Top 5 L.G.A’s Beneficiaries</h2>
        <div class="h-[320px]">
          <BarChart :key="`lga-${chartsKey}`" :chartData="lgaChartData" :chartOptions="horizontalBarOptions" />
        </div>
      </div>
      <div class="rounded-3xl bg-white p-6 shadow-card">
        <h2 class="mb-6 text-xl font-semibold text-slate-800">Award Type</h2>
        <div class="flex flex-col items-center gap-6">
          <div class="flex items-center justify-center">
            <div class="h-[220px] w-[220px] sm:h-[240px] sm:w-[240px]">
              <DonutChart :key="`award-${chartsKey}`" :chartData="awardChartData" :chartOptions="donutOptions" />
            </div>
          </div>
          <div class="w-full max-w-[320px] space-y-4">
            <div class="flex items-center gap-3">
              <span class="inline-block h-4 w-4 rounded-full bg-[#1D4ED8]"></span>
              <span class="font-medium text-slate-700">Merit-Based</span>
              <span class="ml-auto font-semibold text-slate-900">{{ awardPercentages.merit }}%</span>
            </div>
            <div class="flex items-center gap-3">
              <span class="inline-block h-4 w-4 rounded-full bg-[#34D399]"></span>
              <span class="font-medium text-slate-700">Indigent/Need-Based</span>
              <span class="ml-auto font-semibold text-slate-900">{{ awardPercentages.need }}%</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section v-if="activeTab === 'funding-overview'" class="grid gap-6 xl:grid-cols-2">
      <div class="rounded-3xl bg-white p-6 shadow-card">
        <div class="mb-2 flex items-center justify-between">
          <h2 class="text-xl font-semibold text-slate-800">Funding Trend</h2>
        </div>
        <div class="h-[340px]">
          <BarChart :chartData="fundingTrendChartData" :chartOptions="barOptions" />
        </div>
      </div>

      <div class="rounded-3xl bg-white p-6 shadow-card">
        <div class="mb-2 flex items-center justify-between">
          <h2 class="text-xl font-semibold text-slate-800">Funding by Category</h2>
        </div>
        <div class="h-[340px]">
          <BarChart :chartData="fundingByCategoryChartData" :chartOptions="barOptions" />
        </div>
      </div>
    </section>

    <section v-else-if="activeTab === 'academic-performance'" class="grid gap-6 xl:grid-cols-2">
      <div class="flex justify-start xl:col-span-2">
        <label
          class="inline-flex items-center gap-3 rounded-2xl bg-[#bdd3e5] px-4 py-3 text-base font-semibold text-slate-900 shadow-card"
        >
          View by :
          <div class="relative">
            <select
              v-model="selectedView"
              class="appearance-none rounded-lg border border-slate-300 bg-white px-4 py-2 pr-10 text-sm font-medium text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-sky-200"
            >
              <option v-for="option in viewOptions" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
            <span
              class="pointer-events-none absolute inset-y-0 right-3 flex items-center text-slate-400"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                class="h-4 w-4"
              >
                <path
                  stroke="currentColor"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="1.5"
                  d="M6 9l6 6 6-6"
                />
              </svg>
            </span>
          </div>
        </label>
      </div>
      <div class="rounded-3xl bg-white p-6 shadow-card">
        <h2 class="mb-6 text-xl font-semibold text-slate-800">
          Average Performance <span class="font-normal">(Primary, Secondary &amp; Technical)</span>
        </h2>
        <div class="h-[320px]">
          <BarChart
            :chartData="primarySecondaryPerformanceChartData"
            :chartOptions="primarySecondaryPerformanceOptions"
          />
        </div>
      </div>
      <div class="rounded-3xl bg-white p-6 shadow-card">
        <h2 class="mb-4 text-xl font-semibold text-slate-800">
          Performance Distribution
          <span class="font-normal">(Primary, Secondary &amp; Technical)</span>
        </h2>
        <div class="flex flex-col items-center gap-6">
          <div class="flex items-center justify-center">
            <div class="h-[220px] w-[220px] sm:h-[240px] sm:w-[240px]">
              <DonutChart
                :chartData="primarySecondaryPerformanceDistributionChartData"
                :chartOptions="donutOptions"
              />
            </div>
          </div>
          <div class="w-full space-y-4">
            <div
              v-for="segment in primarySecondaryPerformanceDistributionLegend"
              :key="segment.label"
              class="flex items-center gap-3"
            >
              <span
                class="inline-block h-4 w-4 rounded-full"
                :style="{ backgroundColor: segment.color }"
              ></span>
              <span class="font-medium text-slate-700">{{ segment.label }}</span>
              <span class="ml-auto font-semibold text-slate-900">{{ segment.value }}</span>
            </div>
          </div>
        </div>
      </div>
      <div class="rounded-3xl bg-white p-6 shadow-card">
        <h2 class="mb-6 text-xl font-semibold text-slate-800">
          Average Performance <span class="font-normal">(Tertiary)</span>
        </h2>
        <div class="h-[320px]">
          <BarChart
            :chartData="tertiaryPerformanceChartData"
            :chartOptions="tertiaryPerformanceOptions"
          />
        </div>
      </div>
      <div class="rounded-3xl bg-white p-6 shadow-card">
        <h2 class="mb-4 text-xl font-semibold text-slate-800">
          Performance Distribution <span class="font-normal">(Tertiary)</span>
        </h2>
        <div class="flex flex-col items-center gap-6">
          <div class="flex items-center justify-center">
            <div class="h-[220px] w-[220px] sm:h-[240px] sm:w-[240px]">
              <DonutChart
                :chartData="tertiaryPerformanceDistributionChartData"
                :chartOptions="donutOptions"
              />
            </div>
          </div>
          <div class="w-full space-y-4">
            <div
              v-for="segment in tertiaryPerformanceDistributionLegend"
              :key="segment.label"
              class="flex items-center gap-3"
            >
              <span
                class="inline-block h-4 w-4 rounded-full"
                :style="{ backgroundColor: segment.color }"
              ></span>
              <span class="font-medium text-slate-700">{{ segment.label }}</span>
              <span class="ml-auto font-semibold text-slate-900">{{ segment.value }}</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- <section v-else class="rounded-2l bg-white p-10 text-center text-slate-500 shadow-card">
    </section> -->
  </div>
</template>
