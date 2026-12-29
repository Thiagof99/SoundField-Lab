#include <soundfield/validation.hpp>

#include <cmath>
#include <soundfield/geometry.hpp>
#include <soundfield/propagation.hpp>

namespace soundfield {
namespace {

constexpr double max_dimension_m = 1000.0;
constexpr int max_axis_cells = 256;
constexpr int max_cells = 65'536;

bool valid_dimension(double metres)
{
    return std::isfinite(metres) && metres > 0.0 && metres <= max_dimension_m;
}

bool within_bounds(double value, double upper)
{
    return std::isfinite(value) && value >= 0.0 && value <= upper;
}

} // namespace

std::optional<ValidationError> validate_request(const CoverageRequest& request)
{
    const auto& [width_m, depth_m] = request.room;
    if (!valid_dimension(width_m) || !valid_dimension(depth_m)) {
        return ValidationError{ValidationCode::InvalidRoomDimensions, std::nullopt,
                               "Room dimensions must be finite, positive and at most 1000 m."};
    }

    const auto [columns, rows] = request.grid;
    // Short-circuit before division. Comparing by division avoids forming an
    // unchecked product even if the axis limits change independently.
    if (columns < 1 || rows < 1 || columns > max_axis_cells || rows > max_axis_cells
        || columns > max_cells / rows) {
        return ValidationError{ValidationCode::InvalidGridResolution, std::nullopt,
                               "Use 1 to 256 columns and rows with at most 65536 cells."};
    }

    const auto& sources = request.sources;
    if (sources.size() > max_sources) {
        return ValidationError{ValidationCode::TooManySources, std::nullopt,
                               "A request may contain at most 32 sources."};
    }

    const auto& env=request.environment;
    const auto& poly=env.polygon;
    const auto box=rectangle(request.room);
    const geometry::Polygon shape=poly.empty()?geometry::Polygon{box}:geometry::Polygon{poly};
    const auto geometry_error=[](const char* message) {
        return ValidationError{ValidationCode::InvalidGeometry,std::nullopt,message};
    };
    if ((!poly.empty() && !geometry::simple(poly)) || env.surfaces.size()>24
        || !within_bounds(env.boundary_loss_db,60)
        || (env.mode!=Mode::Free && env.mode!=Mode::Direct && env.mode!=Mode::Reflections))
        return geometry_error("Check polygon (3–32 vertices), objects (max 24), mode and reflection loss.");
    const auto in_room=[&](Point p){return within_bounds(p.x_m,width_m)&&within_bounds(p.y_m,depth_m);};
    for (const auto p:poly) if (!in_room(p)) return geometry_error("Outline exceeds room dimensions.");
    auto mirrors=shape.size();
    for (const auto& o:env.surfaces) {
        if (!in_room(o.extent.a)||!in_room(o.extent.b)||!geometry::fits(o,shape)
            ||!within_bounds(o.loss_db,60)||!within_bounds(o.reflection_db,60))
            return geometry_error("Keep objects inside the room, at least 1 mm long, with 0–60 dB losses.");
        if (o.kind==Kind::Wall && o.reflect) ++mirrors;
    }
    // All factors have already been bounded. Include both legs of each reflection.
    const auto paths=env.mode==Mode::Reflections ? 1+2*mirrors : 1;
    const auto work=static_cast<unsigned long long>(columns)*rows*sources.size()
                    *paths*(1+3*poly.size()+env.surfaces.size());
    if (work>12'000'000)
        return ValidationError{ValidationCode::ExcessiveWork,std::nullopt,
            "Simulation budget exceeded. Reduce grid resolution, speakers or objects, or disable reflections."};

    for (std::size_t i = 0; i < sources.size(); ++i) {
        const Source& source = sources[i];
        if (source.id.empty()) {
            return ValidationError{ValidationCode::EmptySourceId, i,
                                   "Source IDs must be nonempty."};
        }
        if (!within_bounds(source.position.x_m, width_m)
            || !within_bounds(source.position.y_m, depth_m)) {
            return ValidationError{ValidationCode::SourceOutsideRoom, i,
                                   "Source coordinates must be finite and inside the room, including its edges."};
        }
        if (!within_bounds(std::abs(source.azimuth),36000) || !within_bounds(source.beam,360)
            || source.beam<1 || !within_bounds(source.off_axis_db,60))
            return ValidationError{ValidationCode::InvalidDirection,i,"Check angle, beam (1–360°) and attenuation (0–60 dB)."};
        if (!poly.empty() && !geometry::contains(poly,source.position))
            return ValidationError{ValidationCode::SourceOutsideRoom,i,"Speaker outside room polygon."};
        for (const auto& o:env.surfaces) if (geometry::occupied(o,source.position))
            return ValidationError{ValidationCode::SourceOutsideRoom,i,"Move speaker outside solid obstacles."};
        if (!within_bounds(source.reference_level_db, 120.0)) {
            return ValidationError{ValidationCode::InvalidReferenceLevel, i,
                                   "Reference levels must be finite and between 0 and 120 dB inclusive."};
        }
    }

    // At most 496 pairs. Scan by later index to identify the first repeat.
    for (std::size_t i = 1; i < sources.size(); ++i) {
        for (std::size_t earlier = 0; earlier < i; ++earlier) {
            if (sources[i].id == sources[earlier].id) {
                return ValidationError{ValidationCode::DuplicateSourceId, i,
                                       "Source IDs must be unique."};
            }
        }
    }
    return std::nullopt;
}

} // namespace soundfield
