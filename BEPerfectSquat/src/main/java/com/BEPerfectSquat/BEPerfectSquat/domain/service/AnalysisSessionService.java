package com.BEPerfectSquat.BEPerfectSquat.domain.service;

import java.time.LocalDateTime;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.BEPerfectSquat.BEPerfectSquat.domain.entity.AnalysisSession;
import com.BEPerfectSquat.BEPerfectSquat.domain.entity.Video;
import com.BEPerfectSquat.BEPerfectSquat.domain.entity.JumpDetail;
import com.BEPerfectSquat.BEPerfectSquat.domain.entity.RepDetail;
import com.BEPerfectSquat.BEPerfectSquat.domain.enums.AnalysisErrorCode;
import com.BEPerfectSquat.BEPerfectSquat.domain.enums.AnalysisSessionState;
import com.BEPerfectSquat.BEPerfectSquat.domain.enums.ExerciseType;
import com.BEPerfectSquat.BEPerfectSquat.domain.exception.AnalysisSessionNotFoundException;
import com.BEPerfectSquat.BEPerfectSquat.domain.repository.AnalysisSessionRepository;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.client.dto.PythonAnalysisResponse;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.client.dto.PythonJumpDetail;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.client.dto.PythonRepDetail;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.service.StorageService;

@Service
public class AnalysisSessionService {
    private static final Logger log = LoggerFactory.getLogger(AnalysisSessionService.class);

    private final AnalysisSessionRepository analysisSessionRepository;
    private final StorageService storageService;

    public AnalysisSessionService(AnalysisSessionRepository analysisSessionRepository, StorageService storageService) {
        this.analysisSessionRepository = analysisSessionRepository;
        this.storageService = storageService;
    }

    // Transacción propia para anular las rutas tras el commit (en afterCommit la transacción original ya no escribe)
    private TransactionTemplate requiresNew;

    @Autowired
    void setTransactionManager(PlatformTransactionManager transactionManager) {
        this.requiresNew = new TransactionTemplate(transactionManager);
        this.requiresNew.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    public AnalysisSession createSession(ExerciseType exerciseType, String ownerId) {
        AnalysisSession newSession = new AnalysisSession();
        newSession.setExerciseType(exerciseType);
        newSession.setOwnerId(ownerId);
        newSession.setState(AnalysisSessionState.WAITING);
        newSession.setCreatedAt(LocalDateTime.now());
        return analysisSessionRepository.save(newSession);
    }

    public List<AnalysisSession> listSessions(String ownerId) {
        return analysisSessionRepository.findAllByOwnerIdOrderByCreatedAtDesc(ownerId);
    }

    // La sesión de otro propietario se trata como inexistente para no revelar que existe
    public AnalysisSession getSessionById(Long id, String ownerId) {
        return analysisSessionRepository.findById(id)
                .filter(session -> ownerId != null && ownerId.equals(session.getOwnerId()))
                .orElseThrow(() -> new AnalysisSessionNotFoundException(id));
    }

    @Transactional
    public AnalysisSession updateSessionWithResults(Long id, PythonAnalysisResponse response) {
        AnalysisSession session = analysisSessionRepository.findById(id)
                .orElseThrow(() -> new AnalysisSessionNotFoundException(id));

        if (session.getState() != AnalysisSessionState.PROCESSING) {
            throw new IllegalStateException(
                    "Solo se pueden añadir resultados a sesiones en estado PROCESSING. Estado actual: "
                            + session.getState());
        }

        session.setTotalReps(response.getTotalReps());
        session.setValidReps(response.getValidReps());
        session.setAvgConcentricVelocity(response.getAverageConcentricVelocity());
        session.setEstimatedRM(response.getEstimatedRM());
        session.setFatigueIndex(response.getFatigueIndex());
        session.setVideoFps(response.getVideoFps());
        session.setLowFpsWarning(response.getLowFpsWarning());
        session.setTotalJumps(response.getTotalJumps());
        session.setBestJumpHeightCm(response.getBestJumpHeightCm());
        session.setAvgJumpHeightCm(response.getAvgJumpHeightCm());
        session.setPeakPowerW(response.getPeakPowerW());

        if (response.getReps() != null) {
            session.getRepDetails().clear();
            for (PythonRepDetail rep : response.getReps()) {
                RepDetail detail = new RepDetail();
                detail.setRepNumber(rep.getRepNumber());
                detail.setValid(rep.getValid());
                detail.setMinHipAngle(rep.getMinHipAngle());
                detail.setMinKneeAngle(rep.getMinKneeAngle());
                detail.setConcentricVelocity(rep.getConcentricVelocity());
                detail.setSession(session);
                session.getRepDetails().add(detail);
            }
        }

        if (response.getJumps() != null) {
            session.getJumpDetails().clear();
            for (PythonJumpDetail jump : response.getJumps()) {
                JumpDetail detail = new JumpDetail();
                detail.setJumpNumber(jump.getJumpNumber());
                detail.setFlightTime(jump.getFlightTime());
                detail.setHeightFlightCm(jump.getHeightFlightCm());
                detail.setTakeoffVelocity(jump.getTakeoffVelocity());
                detail.setMinKneeAngle(jump.getMinKneeAngle());
                detail.setCountermovementDepthCm(jump.getCountermovementDepthCm());
                detail.setHeightDisplacementCm(jump.getHeightDisplacementCm());
                detail.setPeakPowerW(jump.getPeakPowerW());
                detail.setSession(session);
                session.getJumpDetails().add(detail);
            }
        }

        session.setState(AnalysisSessionState.FINISHED);

        // Se registra la ruta del vídeo anotado para que, si no se puede borrar, la retención lo encuentre
        Video video = session.getVideo();
        if (video != null && response.getProcessedVideoFilePath() != null && !response.getProcessedVideoFilePath().isBlank()) {
            video.setProcessedFilePath(response.getProcessedVideoFilePath());
        }
        AnalysisSession saved = analysisSessionRepository.save(session);
        discardVideoFilesOnceStored(session);
        return saved;
    }

    @Transactional
    public void markAsError(Long id, AnalysisErrorCode code) {
        AnalysisSession session = analysisSessionRepository.findById(id)
                .orElseThrow(() -> new AnalysisSessionNotFoundException(id));
        session.setState(AnalysisSessionState.ERROR);
        session.setErrorCode(code);
        analysisSessionRepository.save(session);
        discardVideoFilesOnceStored(session);
    }

    // Los ficheros se borran solo cuando el resultado ya está guardado: si el commit falla, no se pierde ningún vídeo.
    // Dentro de una transacción se hace tras el commit, en una transacción nueva que anula las rutas borradas.
    private void discardVideoFilesOnceStored(AnalysisSession session) {
        if (!TransactionSynchronizationManager.isSynchronizationActive() || requiresNew == null) {
            discardVideoFiles(session);
            return;
        }
        Long sessionId = session.getId();
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                try {
                    requiresNew.executeWithoutResult(status -> analysisSessionRepository.findById(sessionId)
                            .ifPresent(stored -> {
                                discardVideoFiles(stored);
                                analysisSessionRepository.save(stored);
                            }));
                } catch (RuntimeException e) {
                    // El resultado ya está guardado; lo que quede en disco lo borra VideoRetentionJob
                    log.warn("Could not discard the video files of session {}, left for retention", sessionId, e);
                }
            }
        });
    }

    // Opción A de privacidad: al terminar el análisis (FINISHED o ERROR) no se guarda ningún vídeo.
    // Un fallo al borrar nunca cambia el resultado: la ruta se conserva y VideoRetentionJob lo reintenta.
    private void discardVideoFiles(AnalysisSession session) {
        Video video = session.getVideo();
        if (video == null) {
            return;
        }
        if (video.getProcessedFilePath() != null && deleteQuietly(session.getId(), video.getProcessedFilePath())) {
            video.setProcessedFilePath(null);
        }
        if (video.getFilePath() != null && deleteQuietly(session.getId(), video.getFilePath())) {
            video.setFilePath(null);
        }
    }

    private boolean deleteQuietly(Long sessionId, String filePath) {
        try {
            storageService.delete(filePath);
            return true;
        } catch (RuntimeException e) {
            log.warn("Could not delete video file of session {}, left for retention", sessionId, e);
            return false;
        }
    }
}
