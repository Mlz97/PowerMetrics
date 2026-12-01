package com.BEPerfectSquat.BEPerfectSquat.domain.service;

import java.time.LocalDateTime;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.task.TaskRejectedException;
import org.springframework.stereotype.Service;

import com.BEPerfectSquat.BEPerfectSquat.domain.entity.AnalysisSession;
import com.BEPerfectSquat.BEPerfectSquat.domain.entity.Video;
import com.BEPerfectSquat.BEPerfectSquat.domain.enums.AnalysisErrorCode;
import com.BEPerfectSquat.BEPerfectSquat.domain.enums.AnalysisSessionState;
import com.BEPerfectSquat.BEPerfectSquat.domain.model.AnalysisParameters;
import com.BEPerfectSquat.BEPerfectSquat.domain.repository.AnalysisSessionRepository;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.service.StorageService;

// Un reinicio (despliegue) corta los análisis en curso y sus sesiones se quedarían en PROCESSING para siempre.
// Al arrancar: se reencolan si el vídeo sigue en disco; si no, o si la cola está llena, ERROR ANALYSIS_INTERRUPTED.
@Service
public class InterruptedAnalysisRecovery {
    private static final Logger log = LoggerFactory.getLogger(InterruptedAnalysisRecovery.class);

    private final AnalysisSessionRepository analysisSessionRepository;
    private final AnalysisSessionService analysisSessionService;
    private final AnalysisRunner analysisRunner;
    private final StorageService storageService;
    // El bean se crea antes de que el servidor acepte peticiones: lo subido desde entonces ya está en la cola
    private final LocalDateTime startedAt = LocalDateTime.now();

    public InterruptedAnalysisRecovery(AnalysisSessionRepository analysisSessionRepository,
                                       AnalysisSessionService analysisSessionService,
                                       AnalysisRunner analysisRunner,
                                       StorageService storageService) {
        this.analysisSessionRepository = analysisSessionRepository;
        this.analysisSessionService = analysisSessionService;
        this.analysisRunner = analysisRunner;
        this.storageService = storageService;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void recoverInterruptedSessions() {
        for (AnalysisSession session : analysisSessionRepository.findAllByState(AnalysisSessionState.PROCESSING)) {
            try {
                recover(session);
            } catch (RuntimeException e) {
                // Una sesión que no se puede recuperar no impide recuperar las demás
                log.error("Could not recover interrupted session {}", session.getId(), e);
            }
        }
    }

    private void recover(AnalysisSession session) {
        Video video = session.getVideo();
        if (video != null && video.getUploadedAt() != null && !video.getUploadedAt().isBefore(startedAt)) {
            return;
        }
        if (video != null && storageService.exists(video.getFilePath())) {
            try {
                analysisRunner.analyze(session.getId(), video.getFilePath(), session.getExerciseType(),
                        new AnalysisParameters(session.getWeightKg(), session.getBodyWeightKg(), session.getHeightCm()));
                log.info("Requeued interrupted session {}", session.getId());
                return;
            } catch (TaskRejectedException e) {
                log.warn("Queue full, interrupted session {} cannot be requeued", session.getId());
            }
        }
        analysisSessionService.markAsError(session.getId(), AnalysisErrorCode.ANALYSIS_INTERRUPTED);
        log.info("Interrupted session {} marked as ERROR", session.getId());
    }
}
