package com.BEPerfectSquat.BEPerfectSquat.domain.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.BEPerfectSquat.BEPerfectSquat.domain.entity.AnalysisSession;
import com.BEPerfectSquat.BEPerfectSquat.domain.enums.AnalysisSessionState;

public interface AnalysisSessionRepository extends JpaRepository<AnalysisSession, Long>{
    List<AnalysisSession> findAllByOwnerIdOrderByCreatedAtDesc(String ownerId);

    List<AnalysisSession> findAllByState(AnalysisSessionState state);

}
