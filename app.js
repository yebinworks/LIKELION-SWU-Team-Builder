import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { 
  getFirestore, 
  collection, 
  getDocs, 
  addDoc, 
  deleteDoc, 
  doc 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

// --------------------------------------------------------------------------
// FIREBASE 설정 및 초기화
// --------------------------------------------------------------------------
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: `${import.meta.env.VITE_FIREBASE_PROJECT_ID}.firebaseapp.com`,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: `${import.meta.env.VITE_FIREBASE_PROJECT_ID}.appspot.com`,
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const { createApp, ref, onMounted } = Vue;

// --------------------------------------------------------------------------
// VUE APP 인스턴스 정의
// --------------------------------------------------------------------------
const appInstance = createApp({
  setup() {
    // 공통 관리자 상태
    const secretKey = ref('');

    // 동아리원 기본 데이터 정의
    const members = ref([]); // 전체 동아리원 리스트
    const newMember = ref({
      name: '',
      part: ''
    });

    // 팝업 모달 & 커스텀 드롭다운 상태 변수
    const isHistoryModalOpen = ref(false);
    const isDropdownOpen = ref(false);

    // ==========================================================================
    // 동아리원 관리 (CRUD & 파트 정렬)
    // ==========================================================================
    
    /* 파이어베이스에서 동아리원 목록 가져오기 */
    const fetchMembers = async () => {
      try {
        const querySnapshot = await getDocs(collection(db, "members"));
        const memberData = [];
        querySnapshot.forEach((doc) => {
          memberData.push({ id: doc.id, ...doc.data() });
        });

        const partOrder = {
          pm_design: 1,
          frontend: 2,
          backend: 3
        };

        members.value = memberData.sort((a, b) => {
          const orderA = partOrder[a.part] || 99;
          const orderB = partOrder[b.part] || 99;

          if (orderA !== orderB) {
            return orderA - orderB;
          } else {
            return a.name.localeCompare(b.name, 'ko');
          }
        });
        
        resetPastWaitingMembers();
      } catch (error) {
        console.error("데이터 로드 실패:", error);
      }
    };

    /* 신규 동아리원 저장 */
    const addMember = async () => {
      const systemSecret = import.meta.env.VITE_ADMIN_SECRET_KEY;
      if (secretKey.value !== systemSecret) {
        alert("🚨 관리자 비밀번호가 올바르지 않습니다!");
        return;
      }

      try {
        const memberPayload = {
          name: newMember.value.name,
          part: newMember.value.part,
          secret_key: secretKey.value
        };

        await addDoc(collection(db, "members"), memberPayload);
        alert(`${newMember.value.name} 동아리원이 등록되었습니다!`);
        newMember.value.name = '';
        newMember.value.part = '';
        await fetchMembers();
      } catch (error) {
        console.error("멤버 추가 중 오류:", error);
      }
    };

    /* 특정 동아리원 영구삭제 */
    const deleteMember = async (id) => {
      const systemSecret = import.meta.env.VITE_ADMIN_SECRET_KEY;
      if (secretKey.value !== systemSecret) {
        alert("🚨 관리자 비밀번호가 올바르지 않습니다!");
        return;
      }

      if (!confirm("정말 삭제하시겠습니까?")) return;

      try {
        await deleteDoc(doc(db, "members", id));
        alert("삭제되었습니다.");
        await fetchMembers();
      } catch (error) {
        console.error("멤버 삭제 중 오류:", error);
      }
    };

    // ==========================================================================
    // 지난 활동 수동 입력
    // ==========================================================================
    
    const pastActivityForm = ref({
      title: '',
      teamCount: 3,
      teams: []
    });

    const pastWaitingMembers = ref([]);
    let draggedPastMember = null;
    let pastSourceLocation = null;

    const resetPastWaitingMembers = () => {
      pastWaitingMembers.value = [...members.value];
    };

    /* 지정된 팀 수만큼 드롭존 레이아웃 생성 */
    const setupPastTeams = () => {
      if (!pastActivityForm.value.title.trim()) {
        alert("과거 활동명을 먼저 입력해 주세요!");
        return;
      }
      const tempTeams = [];
      for (let i = 1; i <= pastActivityForm.value.teamCount; i++) {
        tempTeams.push({ teamNumber: i, memberIds: [] });
      }
      pastActivityForm.value.teams = tempTeams;
      resetPastWaitingMembers();
    };

    // 드래그 앤 드롭 트리거 핸들러
    const onDragStartPast = (event, member, source) => {
      draggedPastMember = member;
      pastSourceLocation = source;
    };

    const onDropToPastWaiting = (event) => {
      if (!draggedPastMember || pastSourceLocation === 'waiting') return;

      const sourceTeam = pastActivityForm.value.teams[pastSourceLocation];
      sourceTeam.memberIds = sourceTeam.memberIds.filter(id => id !== draggedPastMember.id);

      pastWaitingMembers.value.push(draggedPastMember);
      pastWaitingMembers.value.sort((a, b) => a.name.localeCompare(b.name));

      draggedPastMember = null;
      pastSourceLocation = null;
    };

    const onDropToPastTeam = (event, targetTeamIndex) => {
      if (!draggedPastMember || pastSourceLocation === targetTeamIndex) return;

      if (pastSourceLocation === 'waiting') {
        pastWaitingMembers.value = pastWaitingMembers.value.filter(m => m.id !== draggedPastMember.id);
      } else {
        const sourceTeam = pastActivityForm.value.teams[pastSourceLocation];
        sourceTeam.memberIds = sourceTeam.memberIds.filter(id => id !== draggedPastMember.id);
      }

      const targetTeam = pastActivityForm.value.teams[targetTeamIndex];
      targetTeam.memberIds.push(draggedPastMember.id);

      draggedPastMember = null;
      pastSourceLocation = null;
    };

    const getMemberById = (id) => members.value.find(m => m.id === id);
    const getMemberNameById = (id) => {
      const found = getMemberById(id);
      return found ? found.name : "알 수 없음";
    };

    /* 팀 정보 저장 */
    const savePastActivity = async () => {
      const systemSecret = import.meta.env.VITE_ADMIN_SECRET_KEY;
      if (secretKey.value !== systemSecret) {
        alert("🚨 관리자 비밀번호가 올바르지 않습니다!");
        return;
      }

      if (!pastActivityForm.value.title.trim()) {
        alert("과거 활동명을 입력해 주세요!");
        return;
      }

      const hasEmptyTeam = pastActivityForm.value.teams.some(t => t.memberIds.length === 0);
      if (hasEmptyTeam) {
        alert("⚠️ 비어있는 조가 있습니다. 확인해 주세요!");
        return;
      }

      try {
        const projectPayload = {
          title: pastActivityForm.value.title,
          startDate: new Date().toISOString().split('T')[0],
          secret_key: secretKey.value,
          teams: pastActivityForm.value.teams
        };

        await addDoc(collection(db, "projects"), projectPayload);
        alert(`🎉 '${pastActivityForm.value.title}' 활동 데이터가 저장되었습니다!`);
        
        pastActivityForm.value.title = '';
        pastActivityForm.value.teams = [];
        resetPastWaitingMembers();
        
        await fetchPastProjects();
      } catch (error) {
        console.error("과거 활동 저장 실패:", error);
      }
    };

    // ==========================================
    // 조합 최대한 안 겹치게 새로운 팀 짜기
    // ==========================================
    
    const projectForm = ref({
      title: '',
      teamCount: 4,
      pmDesignPerTeam: 1,
      frontendPerTeam: 2,
      backendPerTeam: 2
    });

    const generatedTeams = ref([]);
    const newWaitingMembers = ref([]);
    const overlappingPairs = ref([]);
    const pastProjects = ref([]);

    let draggedNewMember = null;
    let sourceNewTeamNumber = null;

    const fetchPastProjects = async () => {
      try {
        const querySnapshot = await getDocs(collection(db, "projects"));
        const projects = [];
        querySnapshot.forEach((doc) => {
          projects.push({ id: doc.id, ...doc.data() });
        });
        pastProjects.value = projects;
      } catch (e) {
        console.error("이력 데이터 로드 실패", e);
      }
    };

    /* 겹침 연산을 최소화하는 그리디 랜덤 최적 분배 매칭 실행 알고리즘 */
    const buildTeams = async () => {
      if (!projectForm.value.title.trim()) {
        alert("프로젝트 이름을 입력해 주세요!");
        return;
      }

      await fetchPastProjects();

      const historyMap = new Map();
      pastProjects.value.forEach(proj => {
        proj.teams.forEach(team => {
          const ids = team.memberIds;
          for (let i = 0; i < ids.length; i++) {
            for (let j = i + 1; j < ids.length; j++) {
              historyMap.set(`${ids[i]}-${ids[j]}`, proj.title);
              historyMap.set(`${ids[j]}-${ids[i]}`, proj.title);
            }
          }
        });
      });

      const pool = {
        pm_design: members.value.filter(m => m.part === 'pm_design'),
        frontend: members.value.filter(m => m.part === 'frontend'),
        backend: members.value.filter(m => m.part === 'backend')
      };

      let bestCombination = null;
      let minPenalty = Infinity;
      let bestOverlaps = [];

      for (let sim = 0; sim < 500; sim++) {
        const currentPool = {
          pm_design: [...pool.pm_design].sort(() => Math.random() - 0.5),
          frontend: [...pool.frontend].sort(() => Math.random() - 0.5),
          backend: [...pool.backend].sort(() => Math.random() - 0.5)
        };

        const tempTeams = [];
        for (let t = 1; t <= projectForm.value.teamCount; t++) {
          tempTeams.push({ teamNumber: t, members: [] });
        }

        tempTeams.forEach(team => {
          for (let i = 0; i < projectForm.value.pmDesignPerTeam; i++) {
            if (currentPool.pm_design.length > 0) team.members.push(currentPool.pm_design.pop());
          }
          for (let i = 0; i < projectForm.value.frontendPerTeam; i++) {
            if (currentPool.frontend.length > 0) team.members.push(currentPool.frontend.pop());
          }
          for (let i = 0; i < projectForm.value.backendPerTeam; i++) {
            if (currentPool.backend.length > 0) team.members.push(currentPool.backend.pop());
          }
        });

        const remaining = [...currentPool.pm_design, ...currentPool.frontend, ...currentPool.backend];
        remaining.forEach(member => {
          tempTeams.sort((a, b) => a.members.length - b.members.length);
          tempTeams[0].members.push(member);
        });

        tempTeams.sort((a, b) => a.teamNumber - b.teamNumber);

        let currentPenalty = 0;
        const currentOverlaps = [];

        tempTeams.forEach(team => {
          const membersInTeam = team.members;
          for (let i = 0; i < membersInTeam.length; i++) {
            for (let j = i + 1; j < membersInTeam.length; j++) {
              const m1 = membersInTeam[i];
              const m2 = membersInTeam[j];
              const pairKey = `${m1.id}-${m2.id}`;

              if (historyMap.has(pairKey)) {
                currentPenalty += 1;

                if (m1.part === m2.part) {
                  currentOverlaps.push({
                    key: pairKey,
                    m1: m1.name,
                    m2: m2.name,
                    projectTitle: historyMap.get(pairKey)
                  });
                }
              }
            }
          }
        });

        if (currentPenalty < minPenalty) {
          minPenalty = currentPenalty;
          bestCombination = tempTeams;
          bestOverlaps = currentOverlaps;
        }

        if (minPenalty === 0) break;
      }

      generatedTeams.value = bestCombination;
      overlappingPairs.value = bestOverlaps;
      newWaitingMembers.value = [];
    };

    // 실시간 매칭 조 조율 핸들러 (드래그 앤 드롭)
    const onDragStartNew = (event, member, source) => {
      draggedNewMember = member;
      sourceNewTeamNumber = source;
    };

    const onDropToNewWaiting = (event) => {
      if (!draggedNewMember || sourceNewTeamNumber === 'waiting') return;

      const sourceTeam = generatedTeams.value.find(t => t.teamNumber === sourceNewTeamNumber);
      sourceTeam.members = sourceTeam.members.filter(m => m.id !== draggedNewMember.id);

      newWaitingMembers.value.push(draggedNewMember);
      newWaitingMembers.value.sort((a, b) => a.name.localeCompare(b.name));

      recalculateOverlaps();

      draggedNewMember = null;
      sourceNewTeamNumber = null;
    };

    const onDropNewTeam = (event, targetTeamNumber) => {
      if (!draggedNewMember || sourceNewTeamNumber === targetTeamNumber) return;

      if (sourceNewTeamNumber === 'waiting') {
        newWaitingMembers.value = newWaitingMembers.value.filter(m => m.id !== draggedNewMember.id);
      } else {
        const sourceTeam = generatedTeams.value.find(t => t.teamNumber === sourceNewTeamNumber);
        sourceTeam.members = sourceTeam.members.filter(m => m.id !== draggedNewMember.id);
      }

      const targetTeam = generatedTeams.value.find(t => t.teamNumber === targetTeamNumber);
      targetTeam.members.push(draggedNewMember);

      recalculateOverlaps();

      draggedNewMember = null;
      sourceNewTeamNumber = null;
    };

    /**
     * 드래그 조율 중 실시간 겹침 가중치 재연산하여 출력
     */
    const recalculateOverlaps = () => {
      const historyMap = new Map();
      pastProjects.value.forEach(proj => {
        proj.teams.forEach(team => {
          const ids = team.memberIds;
          for (let i = 0; i < ids.length; i++) {
            for (let j = i + 1; j < ids.length; j++) {
              historyMap.set(`${ids[i]}-${ids[j]}`, proj.title);
              historyMap.set(`${ids[j]}-${ids[i]}`, proj.title);
            }
          }
        });
      });

      const currentOverlaps = [];
      generatedTeams.value.forEach(team => {
        const membersInTeam = team.members;
        for (let i = 0; i < membersInTeam.length; i++) {
          for (let j = i + 1; j < membersInTeam.length; j++) {
            const m1 = membersInTeam[i];
            const m2 = membersInTeam[j];
            const pairKey = `${m1.id}-${m2.id}`;

            if (m1.part === m2.part && historyMap.has(pairKey)) {
              currentOverlaps.push({
                key: pairKey,
                m1: m1.name,
                m2: m2.name,
                projectTitle: historyMap.get(pairKey)
              });
            }
          }
        }
      });
      overlappingPairs.value = currentOverlaps;
    };

    /**
     * 완성된 새로운 팀 구성을 과거 활동 이력으로 저장 및 동기화
     */
    const saveProjectAndTeams = async () => {
      const systemSecret = import.meta.env.VITE_ADMIN_SECRET_KEY;
      if (secretKey.value !== systemSecret) {
        alert("🚨 관리자 비밀번호가 올바르지 않습니다!");
        return;
      }

      if (!confirm(`현재 배치된 팀으로 '${projectForm.value.title}'을 최종 저장할까요?`)) return;

      try {
        const projectPayload = {
          title: projectForm.value.title,
          startDate: new Date().toISOString().split('T')[0],
          secret_key: secretKey.value,
          teams: generatedTeams.value.map(t => ({
            teamNumber: t.teamNumber,
            memberIds: t.members.map(m => m.id)
          }))
        };

        await addDoc(collection(db, "projects"), projectPayload);
        alert("🎉 프로젝트가 성공적으로 저장되었습니다!");
        
        projectForm.value.title = '';
        generatedTeams.value = [];
        overlappingPairs.value = [];
        newWaitingMembers.value = [];
        await fetchPastProjects();
      } catch (error) {
        console.error("저장 실패:", error);
      }
    };

    // ==========================================================================
    // 지난 팀 빌딩 이력 모달 팝업 컨트롤러
    // ==========================================================================
    
    const openHistoryModal = async () => {
      await fetchPastProjects();
      isHistoryModalOpen.value = true;
    };

    const closeHistoryModal = () => {
      isHistoryModalOpen.value = false;
    };

    /**
     * 데이터베이스에 기록되어 있는 과거 프로젝트 조 정보 제거
     */
    const deleteProject = async (id) => {
      const systemSecret = import.meta.env.VITE_ADMIN_SECRET_KEY;
      if (secretKey.value !== systemSecret) {
        alert("🚨 관리자 비밀번호가 올바르지 않습니다!");
        return;
      }

      if (!confirm("정말 이 활동 이력을 완전히 삭제하시겠습니까?\n삭제 시 이후 팀 빌딩 겹침 감지에 반영되지 않습니다.")) return;

      try {
        await deleteDoc(doc(db, "projects", id));
        alert("이력 삭제가 완료되었습니다.");
        await fetchPastProjects();
      } catch (error) {
        console.error("이력 삭제 오류:", error);
      }
    };

    // ==========================================================================
    // 커스텀 드롭다운 제어 컨트롤러
    // ==========================================================================
    
    const toggleDropdown = () => {
      isDropdownOpen.value = !isDropdownOpen.value;
    };

    const closeDropdown = () => {
      isDropdownOpen.value = false;
    };

    /**
     * 드롭다운 메뉴 아이템 클릭 시 바인딩 값을 반영하고 목록 닫기
     */
    const selectPart = (part) => {
      newMember.value.part = part;
      isDropdownOpen.value = false;
    };

    const getPartLabel = (part) => {
      const labels = {
        pm_design: '기획/디자인',
        frontend: '프론트엔드',
        backend: '백엔드'
      };
      return labels[part] || part;
    };

    // --------------------------------------------------------------------------
    // 생명주기 마운트 훅
    // --------------------------------------------------------------------------
    onMounted(() => {
      fetchMembers();
      fetchPastProjects();
    });

    // 반환 리스트 정의
    return {
      secretKey,
      members,
      newMember,
      addMember,
      deleteMember,
      getPartLabel,
      
      // 커스텀 드롭다운 관련
      isDropdownOpen,
      toggleDropdown,
      closeDropdown,
      selectPart,
      
      // 지난 활동 드래그 제어
      pastActivityForm,
      pastWaitingMembers,
      setupPastTeams,
      onDragStartPast,
      onDropToPastWaiting,
      onDropToPastTeam,
      getMemberById,
      getMemberNameById,
      savePastActivity,

      // 신규 팀 빌딩 분배 알고리즘
      projectForm,
      generatedTeams,
      newWaitingMembers,
      onDropToNewWaiting,
      overlappingPairs,
      buildTeams,
      onDragStartNew,
      onDropNewTeam,
      saveProjectAndTeams,

      // 이력 관리 팝업 모달
      isHistoryModalOpen,
      openHistoryModal,
      closeHistoryModal,
      deleteProject,
      pastProjects
    };
  }
});

// --------------------------------------------------------------------------
// 커스텀 디렉티브 등록
// --------------------------------------------------------------------------
appInstance.directive('click-outside', {
  mounted(el, binding) {
    el.clickOutsideEvent = function (event) {
      // 드롭다운 본체 외부를 클릭한 경우 지정된 콜백 실행
      if (!(el === event.target || el.contains(event.target))) {
        binding.value(event);
      }
    };
    document.addEventListener('click', el.clickOutsideEvent);
  },
  unmounted(el) {
    document.removeEventListener('click', el.clickOutsideEvent);
  }
});

appInstance.mount('#app');