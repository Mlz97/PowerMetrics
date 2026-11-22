package com.BEPerfectSquat.BEPerfectSquat.domain.repository;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import com.BEPerfectSquat.BEPerfectSquat.domain.entity.Video;

public interface VideoRepository extends JpaRepository<Video, Long> {

    Video findBySession_Id(Long sessionId);

    List<Video> findByUploadedAtBeforeAndFilePathIsNotNull(LocalDateTime cutoff);

    // delete(video) carga la sesion, y su cascade ALL vuelve a guardar el video: el borrado se deshace en silencio
    @Modifying
    @Transactional
    @Query("delete from Video v where v.id = :id")
    int deleteRowById(@Param("id") Long id);

}
