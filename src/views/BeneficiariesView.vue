<script setup>
import { computed, reactive, ref, watch, onMounted } from 'vue'
import { toast } from 'vue3-toastify'
import StatsCard from '@/components/beneficiaries/StatsCard.vue'
import FilterBar from '@/components/beneficiaries/FilterBar.vue'
import BeneficiaryTable from '@/components/beneficiaries/BeneficiaryTable.vue'
import BulkUploadModal from '@/components/beneficiaries/BulkUploadModal.vue'
import SingleBeneficiaryModal from '@/components/beneficiaries/SingleBeneficiaryModal.vue'
import BeneficiaryProfileModal from '@/components/beneficiaries/BeneficiaryProfileModal.vue'
import EditProfileModal from '@/components/beneficiaries/EditProfileModal.vue'
import { downloadBeneficiariesTemplate, uploadBeneficiariesBulk, getBeneficiaries, createBeneficiary } from '@/services/beneficiaries'

const TOAST_DURATION_MS = 1000

// state
const beneficiaries = ref([])

// map API (snake_case) -> UI (camelCase) so the table/filters keep working
function apiToUi(b) {
  return {
    id: b.id,
    name: b.name ?? '',
    gender: b.gender ?? '',
    category: b.category ?? '',
    awardType: b.award_type ?? b.awardType ?? '',
    status: b.status ?? '',
    email: b.email ?? '',
    school: b.school ?? '',
    schoolAddress: b.school_address ?? b.schoolAddress ?? '',
    classLevel: b.class_level ?? b.classLevel ?? '',
    applicationYear: b.application_year ?? b.applicationYear ?? '',
    guardian: b.guardian ?? '',
    guardianContact: b.guardian_contact ?? b.guardianContact ?? '',
    location: b.location ?? '',
    scholarshipAmount: b.scholarship_amount ?? b.scholarshipAmount ?? null,
  }
}

async function loadBeneficiaries() {
  try {
    const data = await getBeneficiaries()
    beneficiaries.value = Array.isArray(data) ? data.map(apiToUi) : []
  } catch (e) {
    console.error(e)
    toast.error('Failed to load beneficiaries')
  }
}

onMounted(() => {
  loadBeneficiaries()
})

const summaryMetrics = computed(() => {
  const list = beneficiaries.value || []
  const total = list.length

  const by = (key) => list.reduce((acc, cur) => {
    const k = cur?.[key] ?? 'Unknown'
    acc[k] = (acc[k] || 0) + 1
    return acc
  }, {})

  const statusCounts = by('status')
  const genderCounts = by('gender')
  const awardCounts = by('awardType')

  const toEntries = (obj) => Object.entries(obj).map(([label, value]) => ({ label, value }))

  return [
    { title: 'Beneficiary', icon: 'users', entries: total ? [{ label: 'Total Beneficiaries', value: total }] : [] },
    { title: 'Status', icon: 'status', entries: toEntries(statusCounts) },
    { title: 'Gender', icon: 'gender', entries: toEntries(genderCounts) },
    { title: 'Award Type', icon: 'award', entries: toEntries(awardCounts) },
  ]
})

const filters = reactive({
  category: '',
  awardType: '',
  status: '',
  gender: '',
  search: '',
})

const page = ref(1)
const pageSize = 10

const showBulkModal = ref(false)
const showSingleModal = ref(false)
const showProfileModal = ref(false)
const showEditModal = ref(false)

const selectedBeneficiary = ref(null)

const profileData = ref({})

const categories = computed(() => {
  const set = new Set(beneficiaries.value.map((beneficiary) => beneficiary.category))
  return [...set]
})

const awardTypes = computed(() => {
  const set = new Set(beneficiaries.value.map((beneficiary) => beneficiary.awardType))
  return [...set]
})

const genders = computed(() => {
  const set = new Set(beneficiaries.value.map((beneficiary) => beneficiary.gender).filter(Boolean))
  return [...set]
})

const filteredBeneficiaries = computed(() => {
  return beneficiaries.value.filter((beneficiary) => {
    const matchesCategory = filters.category ? beneficiary.category === filters.category : true
    const matchesAwardType = filters.awardType ? beneficiary.awardType === filters.awardType : true
    const matchesStatus = filters.status ? beneficiary.status === filters.status : true
    const matchesGender = filters.gender ? beneficiary.gender === filters.gender : true
    const matchesSearch = filters.search
      ? beneficiary.name.toLowerCase().includes(filters.search.toLowerCase())
      : true

    return matchesCategory && matchesAwardType && matchesStatus && matchesGender && matchesSearch
  })
})

const emptyState = computed(() => filteredBeneficiaries.value.length === 0)

watch(
  filters,
  () => {
    page.value = 1
  },
  { deep: true },
)

watch(filteredBeneficiaries, (value) => {
  const maxPage = Math.max(1, Math.ceil(value.length / pageSize))
  if (page.value > maxPage) {
    page.value = maxPage
  }
})

const openAddSingle = () => {
  showSingleModal.value = true
}

const handleChangePage = (value) => {
  page.value = value
}

// Single add (optional: wire to API later). For now, keep UI feedback only.
const handleSubmitSingle = async (payload) => {
  try {
    await createBeneficiary({
      name: payload.fullName,
      email: payload.email || undefined,
      category: payload.category,
      award_type: payload.awardType,
      gender: payload.gender,
      notes: payload.notes || undefined,
    })
    await loadBeneficiaries()
    showSingleModal.value = false
    toast.success('Beneficiary created')
  } catch (e) {
    console.error(e)
    toast.error(e?.message || 'Failed to create beneficiary')
  }
}

// Bulk template download
const handleDownloadTemplate = async () => {
  try {
    await downloadBeneficiariesTemplate()
    toast.success('Template downloaded')
  } catch {
    toast.error('Failed to download template')
  }
}

// Bulk upload: let backend save, then reload list
const handleUploadBulk = async (_payload) => {
  try {
    // If your modal uploads by itself and only emits a summary, we just reload here.
    await loadBeneficiaries()
    // If you wired the modal to emit a File instead, use:
    // await uploadBeneficiariesBulk(_payload); await loadBeneficiaries();
    showBulkModal.value = false
    toast.success('Bulk upload processed')
  } catch (e) {
    console.error(e)
    toast.error('Upload failed')
  }
}

const handleViewProfile = (beneficiary) => {
  selectedBeneficiary.value = beneficiary
  profileData.value = {} // no hardcoded defaults
  showProfileModal.value = true
}

const handleCloseProfile = () => {
  showProfileModal.value = false
  selectedBeneficiary.value = null
  profileData.value = {}
}

const handleEditProfile = (beneficiary) => {
  console.log('Edit profile requested for:', beneficiary)
  selectedBeneficiary.value = beneficiary
  showEditModal.value = true
}

const handleSaveProfile = (updatedData) => {
  console.log('Saving profile data:', updatedData)

  // Find and update the beneficiary in the array
  const index = beneficiaries.value.findIndex((b) => b.id === updatedData.id)
  if (index !== -1) {
    beneficiaries.value[index] = { ...beneficiaries.value[index], ...updatedData }
  }

  // Close the modal
  showEditModal.value = false
  selectedBeneficiary.value = null

  // TODO: Replace with actual API call
  console.log('Profile updated successfully')
}

const handleCloseEdit = () => {
  showEditModal.value = false
  selectedBeneficiary.value = null
}

const handleEditFromProfile = (beneficiary) => {
  console.log('Edit from profile modal:', beneficiary)
  // Close profile modal and open edit modal
  showProfileModal.value = false
  selectedBeneficiary.value = beneficiary
  showEditModal.value = true
}
</script>

<template>
  <div class="space-y-10">
    <section
      class="rounded-[32px] bg-gradient-to-r from-primary-50 via-white to-primary-100 p-8 shadow-card"
    >
      <div class="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        <StatsCard
          v-for="metric in summaryMetrics"
          :key="metric.title"
          :title="metric.title"
          :entries="metric.entries"
          :icon="metric.icon"
        />
      </div>
    </section>

    <section>
      <FilterBar
        :filters="filters"
        :categories="categories"
        :award-types="awardTypes"
        :genders="genders"
        @update:filters="Object.assign(filters, $event)"
        @add-bulk="showBulkModal = true"
        @add-single="openAddSingle"
      >
        <template #leading>
          <h2 class="text-xl font-semibold text-slate-800">Beneficiary Overview</h2>
        </template>
      </FilterBar>
    </section>

    <section class="space-y-4">
      <template v-if="!emptyState">
        <BeneficiaryTable
          :beneficiaries="filteredBeneficiaries"
          :page-size="pageSize"
          :current-page="page"
          @update:page="handleChangePage"
          @row-view-profile="handleViewProfile"
          @row-edit-profile="handleEditProfile"
        />
      </template>
      <div
        v-else
        class="rounded-2xl border border-dashed border-slate-200 bg-white/70 p-12 text-center shadow-card"
      >
        <h3 class="text-lg font-semibold text-slate-700">No beneficiaries found</h3>
        <p class="mt-2 text-sm text-slate-500">
          Try adjusting your filters or search to find beneficiaries.
        </p>
      </div>
    </section>

    <BulkUploadModal
      :open="showBulkModal"
      @close="showBulkModal = false"
      @download-template="handleDownloadTemplate"
      @upload="handleUploadBulk"
    />

    <SingleBeneficiaryModal
      :open="showSingleModal"
      :categories="categories"
      :award-types="awardTypes"
      @close="showSingleModal = false"
      @submit="handleSubmitSingle"
    />

    <BeneficiaryProfileModal
      v-if="showProfileModal && selectedBeneficiary"
      :open="showProfileModal"
      :beneficiary="selectedBeneficiary"
      :profile-data="profileData"
      @close="handleCloseProfile"
      @edit-profile="handleEditFromProfile"
    />

    <EditProfileModal
      v-if="showEditModal && selectedBeneficiary"
      :open="showEditModal"
      :beneficiary="selectedBeneficiary"
      @close="handleCloseEdit"
      @save="handleSaveProfile"
    />
  </div>
</template>

@import url('https://fonts.googleapis.com/css2?family=Poppins:wght@400;600&display=swap');
*{
  padding: 0;
  margin: 0;
  box-sizing: border-box;
  font-family:'Poppins', sans-serif ;
}